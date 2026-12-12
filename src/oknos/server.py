"""The local web server: JSON API plus the static front end in web/."""

from __future__ import annotations

import contextvars
import json
import logging
import mimetypes
import secrets
import threading
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from oknos import actions as actions_mod
from oknos import chat as chat_mod
from oknos import extract as extract_mod
from oknos import jobs as jobs_mod
from oknos import keys as keys_mod
from oknos import settings as settings_mod
from oknos import voicechat as voicechat_mod
from oknos import (coachfiles, curriculum, db, exams, films, health, hosts, levels, listens, lookup, mock, nextstep, official,
                   packs, paths, plan, podcast, progress, readiness, scheduler, scheduling, session, voice)
from oknos.checking import CheckError, check
from oknos.packs import OPEN_TASKS, FormItem, SpeakItem, VocabItem, WriteItem

log = logging.getLogger("oknos.server")

# Some Windows registries map .js to text/plain, which makes browsers refuse ES modules.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/json", ".json")

UI_LANGS = ("en", "tr")
DEFAULT_MINUTES = 10
RECORDING_MAX_BYTES = 20_000_000
RECORDING_TYPES = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/mpeg": ".mp3",
                   "audio/wav": ".wav", "audio/x-wav": ".wav"}


def _podcast_today(profile: dict) -> dict | None:
    """Today's personal episode (daily, else this week's weekly) for the home screen's coach tile."""
    from oknos.podcast_material import learner_lang

    try:
        m = podcast.today_episode(db.today().isoformat(), learner_lang(profile))
    except Exception:  # noqa: BLE001 - the home screen must load whatever is in learner/podcasts/
        log.exception("podcast today")
        return None
    return None if m is None else {k: m.get(k) for k in ("id", "kind", "title", "seconds", "date")}


def _podcast_count() -> int:
    try:
        return len(podcast.listing())
    except Exception:  # the home screen must open even if this breaks
        log.exception("podcasts")
        return 0


def read_profile() -> dict:
    try:
        data = json.loads(paths.profile_path().read_text(encoding="utf-8-sig"))
        return data if isinstance(data, dict) else {}
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def write_profile(changes: dict) -> dict:
    profile = read_profile()
    profile.update(changes)
    paths.ensure_learner_dir()
    paths.profile_path().write_text(json.dumps(profile, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return profile


# In the public demo the visitors share one learner but not one language: each request says its own
# (the X-Oknos-Lang header), and that wins over the profile.
_DEMO_LANG: contextvars.ContextVar[str | None] = contextvars.ContextVar("demo_lang", default=None)


def _lang(profile: dict, fallback: str = "en") -> str:
    lang = _DEMO_LANG.get() or profile.get("ui_lang")
    return lang if lang in UI_LANGS else fallback


def _not_in_demo() -> None:
    if paths.DEMO:
        raise HTTPException(403, "not in the demo: run your own Oknos (github.com/soulipaco/oknos)")


def _minutes(profile: dict) -> int:
    m = profile.get("minutes")
    return m if isinstance(m, int) and 1 <= m <= 120 else DEFAULT_MINUTES


class ProfileIn(BaseModel):
    ui_lang: Literal["en", "tr"] | None = None
    minutes: int | None = None


class WelcomeIn(BaseModel):
    how: Literal["ended", "skipped"] = "ended"


class SessionIn(BaseModel):
    kind: Literal["daily", "extra", "practice", "choose", "exam", "round"] = "daily"
    items: list[str] = []  # practice sessions: these item keys, in this order
    cards: list[dict] = []  # round: the cards of GET /api/practise/round the learner was shown
    what: str | None = None    # choose: words, verbs, reading, listening, tasks, writing, speaking, review
    stage: str | None = None
    lemma: str | None = None
    topic: str | None = None
    exam: str | None = None    # exam: one unit's exam tasks at the exam's level (src/oknos/nextstep.py)
    unit: str | None = None
    minutes: int | None = None
    ui_lang: Literal["en", "tr"] | None = None
    has_voice: bool = False


class ChapterProgressIn(BaseModel):
    section: int | None = None
    finished: bool = False


class ListenIn(BaseModel):
    event: str
    position: float | None = None
    rendered: str | None = None
    listened_at: str | None = None


class ChapterChecksIn(BaseModel):
    items: list[str] = []


class ChapterPracticeIn(BaseModel):
    minutes: int | None = None
    has_voice: bool = False


class ChapterFlagIn(BaseModel):
    section: int
    reason: Literal["wrong", "confusing", "audio", "other"] = "wrong"
    note: str | None = None


class VoiceSampleIn(BaseModel):
    provider: str
    role: Literal["f", "m"] = "f"


class VoiceOrderIn(BaseModel):
    providers: list[str]


class SettingsIn(BaseModel):
    changes: dict[str, Any]


class KeyIn(BaseModel):
    value: str


class FlagIn(BaseModel):
    item_key: str
    reason: Literal["wrong", "confusing", "audio", "other"] = "wrong"
    note: str | None = None


class ChatIn(BaseModel):
    message: str
    thread_id: str | None = None
    context: dict[str, Any] | None = None


class ChatStopIn(BaseModel):
    thread_id: str


class VoiceStartIn(BaseModel):
    thread_id: str | None = None
    context: dict[str, Any] | None = None


class VoiceContextIn(BaseModel):
    context: dict[str, Any] | None = None


class ActionIn(BaseModel):
    input: str | None = None


class ScheduleIn(BaseModel):
    on: bool
    at: str | None = None
    day: Literal["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] | None = None


INBOX_MAX_BYTES = 25_000_000


class LookupIn(BaseModel):
    word: str
    item_key: str | None = None
    ui_lang: Literal["en", "tr"] | None = None


class MockAnswerIn(BaseModel):
    item_key: str
    response: dict[str, Any]


class MockCloseIn(BaseModel):
    by: Literal["learner", "time"] = "learner"


class AttemptIn(BaseModel):
    session_id: int
    item_key: str
    card: dict[str, Any] = {}
    response: dict[str, Any]
    latency_ms: int | None = None
    audio_plays: int = 0
    lookups: int = 0


def _sync_coach_files() -> None:
    """Take in what the coach wrote (feedback, flag verdicts). Never fatal."""
    try:
        conn = db.open_db()
        try:
            coachfiles.sync(conn)
        finally:
            conn.close()
    except Exception:  # a broken coach file must never take the app down
        log.exception("could not read the coach's files")


def _word_count(text: str) -> int:
    return len([w for w in text.split() if any(c.isalnum() for c in w)])


def create_app() -> FastAPI:
    paths.ensure_learner_dir()
    conn = db.open_db()
    catalog = packs.load_all()
    packs.sync_items(conn, catalog)
    conn.close()
    _sync_coach_files()

    app = FastAPI(title="Oknos", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.catalog = catalog
    app.state.lookup = lookup.Index(catalog)

    def reload_content() -> packs.Catalog:
        fresh = packs.load_all()
        c = db.open_db()
        try:
            packs.sync_items(c, fresh)
        finally:
            c.close()
        app.state.catalog = fresh
        app.state.lookup = lookup.Index(fresh)
        _sync_coach_files()
        return fresh

    @app.middleware("http")
    async def demo_language(request: Request, call_next):
        if paths.DEMO:
            lang = request.headers.get("x-oknos-lang")
            if lang in UI_LANGS:
                _DEMO_LANG.set(lang)
        return await call_next(request)

    @app.middleware("http")
    async def no_cache(request: Request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-cache"
        return response

    # Outermost (added last): a request by a name an attacker could point at this computer (DNS rebinding)
    # never reaches the app, whatever its path (src/oknos/hosts.py).
    app.add_middleware(hosts.HostGuard)

    @app.get("/health")
    def get_health():
        return health.report(app.state.catalog)

    @app.get("/api/home")
    def home():
        profile = read_profile()
        lang = _lang(profile)
        _sync_coach_files()
        conn = db.open_db()
        try:
            stats = session.home_stats(conn, app.state.catalog, lang)
            coach = coach_block(conn)
            try:
                cur = curriculum.summary(conn, app.state.catalog)
                cur_brief = None
                next_action = curriculum.next_action(curriculum.progress(conn, app.state.catalog),
                                                     stats["today"]["state"], stats["due"]["vocab"])
                if cur is not None:
                    cur_brief = {k: cur[k] for k in ("curriculum", "title", "current", "stages_done", "stages_total")}
                    nxt = cur["current"]["order"] + 1
                    cur_brief["next"] = cur["stages"][nxt] if nxt < len(cur["stages"]) else None
            except Exception:  # the home screen must open even if the curriculum breaks
                log.exception("curriculum")
                cur_brief = None
                next_action = {"kind": "daily", "stage": None, "then": None}
            try:
                words = session.home_words(conn, app.state.catalog, lang)
            except Exception:  # the home screen must open even if this breaks
                log.exception("home words")
                words = None
            try:
                mock.expire(conn, app.state.catalog)
                ready_full = readiness.all_readiness(conn, app.state.catalog)
                ready_brief = {k: _brief(v) for k, v in ready_full.items()}
            except Exception:  # the home screen must open even if readiness breaks
                log.exception("readiness")
                ready_full, ready_brief = None, None
            try:  # the Exam screen's next step, for the home's exam tile
                exam_step = _exam_step(conn, profile, lang, ready_full)[0] if ready_full is not None else None
            except Exception:
                log.exception("next step")
                exam_step = None
            try:
                strip = progress.strip(conn, app.state.catalog, lang)
            except Exception:  # the home screen must open even if this breaks
                log.exception("progress strip")
                strip = None
            try:
                # In the demo every visitor may see it once: their browser remembers, not the profile.
                welcome = films.welcome_due(conn, profile) or paths.DEMO
            except Exception:  # the home screen must open even if this breaks
                log.exception("welcome film")
                welcome = False
        finally:
            conn.close()
        return {
            "coach": coach,
            "readiness": ready_brief,
            "exam_step": exam_step,
            "curriculum": cur_brief,
            "words": words,
            "next_action": next_action,
            "target_exam": profile.get("target_exam"),
            "ui_lang": profile.get("ui_lang") if profile.get("ui_lang") in UI_LANGS and not paths.DEMO else None,
            "demo": paths.DEMO,
            "minutes": _minutes(profile),
            "packs": [{"id": p.id, "title": p.manifest.title.model_dump(), "items": len(p.items)}
                      for p in app.state.catalog.packs],
            "stats": stats,
            "progress": strip,
            "today": db.today().isoformat(),
            "welcome_film": welcome,
            "podcasts": _podcast_count(),
            "podcast_today": _podcast_today(profile),
        }

    def _brief(r: dict) -> dict:
        return {"exam": r["exam"], "short": r["short"], "level": r["level"], "verdict": r["verdict"]["state"],
                "units": [{k: u[k] for k in ("unit", "points", "pass_line", "state", "estimate", "low", "high",
                                             "evidence", "evidence_needed")} for u in r["units"]]}

    def coach_block(conn) -> dict:
        today = db.today()
        ready = conn.execute("SELECT id, kind FROM submissions WHERE status='marked' AND feedback_seen_at IS NULL "
                             "ORDER BY id DESC").fetchall()
        waiting = conn.execute("SELECT COUNT(*) FROM submissions WHERE status='new'").fetchone()[0]
        total = conn.execute("SELECT COUNT(*) FROM submissions").fetchone()[0]
        try:
            problems = coachfiles.run_problems()
            dates = coachfiles.next_dates(today)
            message = coachfiles.message_for_home(today)
        except Exception:
            log.exception("coach files")
            problems, dates, message = [], None, None
        try:
            if paths.DEMO:
                running, suggest = None, None
            else:
                cat = actions_mod.catalogue(conn, app.state.catalog)
                running, suggest = cat["running"], cat["suggest"]
                if suggest and not cat["agent"]["id"]:
                    suggest = None
        except Exception:
            log.exception("coach actions")
            running, suggest = None, None
        return {
            "running": running,
            "suggest": suggest,
            "message": message,
            "dates": dates,
            "feedback_ready": [{"id": r["id"], "kind": r["kind"]} for r in ready],
            "submissions_waiting": waiting,
            "submissions_total": total,
            "run_problems": problems,
        }

    @app.post("/api/profile")
    def set_profile(body: ProfileIn):
        if paths.DEMO:  # the visitor's language stays in their browser; the shared profile is not changed
            profile = read_profile()
            return {"ui_lang": body.ui_lang or _lang(profile), "minutes": _minutes(profile)}
        changes: dict[str, Any] = {}
        if body.ui_lang:
            changes["ui_lang"] = body.ui_lang
        if body.minutes is not None:
            if not 1 <= body.minutes <= 120:
                raise HTTPException(422, "minutes must be between 1 and 120")
            changes["minutes"] = body.minutes
        profile = write_profile(changes) if changes else read_profile()
        return {"ui_lang": profile.get("ui_lang"), "minutes": _minutes(profile)}

    def _same_origin(request: Request) -> None:
        # The chat starts a program on this computer, and Settings → Keys writes the learner's keys:
        # only the app's own page may ask for either.
        origin = request.headers.get("origin")
        if origin and origin.split("://", 1)[-1] != request.headers.get("host"):
            raise HTTPException(403, "only the app's own page may ask for this")

    # ---------- the Settings screen (src/oknos/settings.py) ----------

    @app.get("/api/settings")
    def settings_get(request: Request):
        return settings_mod.current(app.state.catalog, request.url.port)

    @app.post("/api/settings")
    def settings_set(body: SettingsIn, request: Request):
        _not_in_demo()
        try:
            settings_mod.apply(body.changes, app.state.catalog)
        except settings_mod.Invalid as e:
            raise HTTPException(422, str(e))
        return settings_mod.current(app.state.catalog, request.url.port)

    # Settings → This computer: what the agent work cost (src/oknos/usage.py). Read only; not in the demo.

    @app.get("/api/usage")
    def usage_get():
        _not_in_demo()
        from oknos import usage as usage_mod
        return usage_mod.summary()

    # Settings → Keys (src/oknos/keys.py): the learner's own keys in learner/secrets.env. A value goes
    # in and is never sent back; only whether it is set, from where, and its last four characters.

    @app.get("/api/settings/keys")
    def keys_get():
        _not_in_demo()
        return {"keys": keys_mod.rows()}

    @app.post("/api/settings/keys/{name}")
    def keys_save(name: str, body: KeyIn, request: Request):
        _not_in_demo()
        _same_origin(request)
        try:
            keys_mod.save(name, body.value)
        except keys_mod.Invalid as e:
            raise HTTPException(404 if name not in keys_mod.KEY_NAMES else 422, str(e))
        return {"keys": keys_mod.rows()}

    @app.delete("/api/settings/keys/{name}")
    def keys_remove(name: str, request: Request):
        _not_in_demo()
        _same_origin(request)
        try:
            keys_mod.remove(name)
        except keys_mod.Invalid as e:
            raise HTTPException(404, str(e))
        return {"keys": keys_mod.rows()}

    @app.post("/api/settings/keys/{name}/test")
    def keys_test(name: str, request: Request):
        _not_in_demo()
        _same_origin(request)
        try:
            return keys_mod.safe_test(name)
        except keys_mod.Invalid as e:
            raise HTTPException(404, str(e))

    @app.post("/api/session")
    def new_session(body: SessionIn):
        profile = read_profile()
        lang = body.ui_lang or _lang(profile)
        minutes = _minutes(profile) if body.kind == "daily" else 5
        if body.kind == "daily":
            minutes = coachfiles.restart_minutes(db.today()) or minutes  # the coach asked for a small restart
        conn = db.open_db()
        try:
            if body.kind == "choose":
                try:
                    return session.chosen(conn, app.state.catalog, lang, body.what or "words",
                                          max(2, min(60, body.minutes or 10)), body.stage, body.lemma, body.topic,
                                          has_voice=body.has_voice)
                except ValueError as e:
                    raise HTTPException(422, str(e))
            if body.kind == "exam":
                bp = exams.load_blueprints().get(body.exam or "")
                if bp is None or bp.unit(body.unit or "") is None:
                    raise HTTPException(422, "exam and unit must name a unit of an exam")
                return nextstep.practice(conn, app.state.catalog, lang, bp.id, body.unit,
                                         max(2, min(60, body.minutes or nextstep.PRACTICE_MINUTES)))
            if body.kind == "round":  # Practise's quick round, opened by its first answer
                return session.open_round(conn, app.state.catalog, lang, body.cards)
            if body.kind == "practice":
                missing = [k for k in body.items if k not in app.state.catalog.items]
                if missing or not body.items:
                    raise HTTPException(404, f"unknown items: {missing}")
                return session.practice(conn, app.state.catalog, lang, body.items)
            return session.build(conn, app.state.catalog, lang, minutes, body.kind, has_voice=body.has_voice)
        finally:
            conn.close()

    @app.post("/api/attempt")
    def attempt(body: AttemptIn):
        entry = app.state.catalog.items.get(body.item_key)
        if entry is None:
            raise HTTPException(404, f"unknown item {body.item_key}")
        _, item = entry
        try:
            result = check(item, body.card, body.response)
        except CheckError as e:
            raise HTTPException(422, str(e))
        record = {"card": {k: v for k, v in body.card.items() if k != "item_key"}, "response": body.response}
        if paths.DEMO and isinstance(item, OPEN_TASKS):
            # A visitor's writing is not kept, nor shown to the next visitor: only that it was done.
            record = {"card": record["card"], "response": {"demo": True}}
        recording = None
        if isinstance(item, SpeakItem) and body.response.get("recording"):
            recording = _recording_file(body.response["recording"])
            if recording is None:
                raise HTTPException(422, "that recording was not uploaded")
        expected = session.DEFAULT_SECONDS[session.card_class(item)]
        quick = body.latency_ms is not None and body.latency_ms < expected * 1000 * 0.5
        conn = db.open_db()
        try:
            if conn.execute("SELECT 1 FROM sessions WHERE id=?", (body.session_id,)).fetchone() is None:
                raise HTTPException(404, f"unknown session {body.session_id}")
            with conn:
                cur = conn.execute(
                    """
                    INSERT INTO attempts(session_id, item_key, ts, response_json, score, correct, latency_ms,
                                         lookups, audio_plays, accent_note)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        body.session_id,
                        body.item_key,
                        db.now(),
                        json.dumps(record, ensure_ascii=False),
                        result.score,
                        None if result.correct is None else int(result.correct),
                        body.latency_ms,
                        max(0, body.lookups),
                        body.audio_plays,
                        result.accent_note,
                    ),
                )
                conn.execute(
                    "UPDATE sessions SET items_done=(SELECT COUNT(*) FROM attempts WHERE session_id=?) WHERE id=?",
                    (body.session_id, body.session_id),
                )
                state = None
                submission_id = None
                if isinstance(item, OPEN_TASKS):
                    if not paths.DEMO:
                        submission_id = _save_submission(conn, item, body, cur.lastrowid, recording)
                else:
                    state = scheduler.record(conn, body.item_key, item.type, result.correct, result.score,
                                             lookups=max(0, body.lookups), accent_note=bool(result.accent_note),
                                             quick=quick)
        finally:
            conn.close()
        out: dict[str, Any] = {
            "attempt_id": cur.lastrowid,
            "submission_id": submission_id,
            "score": result.score,
            "correct": result.correct,
            "answer": result.answer,
            "parts": result.parts,
            "accent_note": result.accent_note,
            "explain": item.explain.model_dump() if item.explain else None,
            "next_due": state.due_at if state else None,
            "demo": paths.DEMO,
        }
        if isinstance(item, VocabItem) and item.example:
            out["example"] = item.example.model_dump()
        if isinstance(item, FormItem) and item.translation:
            out["translation"] = item.translation.model_dump()
        return out

    def _recording_file(name: str):
        base = coachfiles.recordings_dir().resolve()
        target = (paths.learner_dir() / name).resolve()
        if base in target.parents and target.is_file():
            return target
        return None

    def _save_submission(conn, item, body: AttemptIn, attempt_id: int, recording) -> int | None:
        if body.response.get("skipped"):
            return None
        if isinstance(item, WriteItem):
            text = body.response["text"].strip()
            cur = conn.execute(
                "INSERT INTO submissions(item_key, session_id, attempt_id, ts, kind, text, word_count) "
                "VALUES (?, ?, ?, ?, 'writing', ?, ?)",
                (body.item_key, body.session_id, attempt_id, db.now(), text, _word_count(text)))
            return cur.lastrowid
        if recording is None:
            return None  # spoke aloud without recording: counted as done, nothing to mark
        cur = conn.execute(
            "INSERT INTO submissions(item_key, session_id, attempt_id, ts, kind) VALUES (?, ?, ?, ?, 'speaking')",
            (body.item_key, body.session_id, attempt_id, db.now()))
        sid = cur.lastrowid
        final = recording.with_name(f"{sid}{recording.suffix}")
        recording.replace(final)
        conn.execute("UPDATE submissions SET recording_path=? WHERE id=?",
                     (final.relative_to(paths.learner_dir()).as_posix(), sid))
        return sid

    @app.post("/api/recording")
    async def upload_recording(request: Request):
        """A speaking recording, sent as the raw request body (no form encoding)."""
        _not_in_demo()
        kind = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
        ext = RECORDING_TYPES.get(kind)
        if ext is None:
            raise HTTPException(415, f"unsupported audio type {kind!r}")
        data = await request.body()
        if not data:
            raise HTTPException(422, "the recording is empty")
        if len(data) > RECORDING_MAX_BYTES:
            raise HTTPException(413, "the recording is too long")
        folder = coachfiles.recordings_dir()
        folder.mkdir(parents=True, exist_ok=True)
        name = f"upload-{db.today().isoformat()}-{secrets.token_hex(4)}{ext}"
        (folder / name).write_bytes(data)
        return {"recording": f"recordings/{name}"}

    @app.api_route("/recordings/{name}", methods=["GET", "HEAD"])
    def get_recording(name: str):
        target = _recording_file(f"recordings/{name}")
        if target is None:
            raise HTTPException(404, "no such recording")
        return FileResponse(target)

    def _submission_json(r, full: bool) -> dict:
        entry = app.state.catalog.items.get(r["item_key"])
        item = entry[1] if entry else None
        out = {"id": r["id"], "kind": r["kind"], "ts": r["ts"], "item_key": r["item_key"], "status": r["status"],
               "word_count": r["word_count"], "seen": bool(r["feedback_seen_at"]),
               "prompt": item.prompt.model_dump() if isinstance(item, (WriteItem, SpeakItem)) else None}
        if full:
            out["text"] = r["text"]
            out["recording"] = f"/{r['recording_path']}" if r["recording_path"] else None
            if isinstance(item, WriteItem):
                out["words"] = item.words
            if isinstance(item, SpeakItem) and item.model:
                out["model"] = item.model.model_dump()
            fb = coachfiles.feedback(r["id"])
            out["feedback"] = fb.model_dump() if fb else None
            tr = coachfiles.transcript(r["id"])
            out["transcript"] = tr.get("text") if tr else None
        return out

    @app.get("/api/submissions")
    def list_submissions():
        _sync_coach_files()
        conn = db.open_db()
        try:
            rows = conn.execute("SELECT * FROM submissions ORDER BY id DESC LIMIT 100").fetchall()
        finally:
            conn.close()
        return {"submissions": [_submission_json(r, False) for r in rows]}

    @app.get("/api/submissions/{submission_id}")
    def get_submission(submission_id: int):
        _sync_coach_files()
        conn = db.open_db()
        try:
            r = conn.execute("SELECT * FROM submissions WHERE id=?", (submission_id,)).fetchone()
            if r is None:
                raise HTTPException(404, "no such submission")
            out = _submission_json(r, True)
            if out["feedback"] and not r["feedback_seen_at"]:
                with conn:
                    conn.execute("UPDATE submissions SET feedback_seen_at=? WHERE id=?", (db.now(), submission_id))
        finally:
            conn.close()
        return out

    @app.post("/api/session/{session_id}/end")
    def end_session(session_id: int):
        lang = _lang(read_profile())
        conn = db.open_db()
        try:
            session.end(conn, session_id)
            result = session.summary(conn, app.state.catalog, session_id, lang)
            if result is not None:
                result["check"] = curriculum.finish_check(conn, session_id)
        finally:
            conn.close()
        if result is None:
            raise HTTPException(404, f"unknown session {session_id}")
        return result

    # ---------- the curriculum and the learner's own lists (phase 5b) ----------

    @app.get("/api/curriculum")
    def get_curriculum():
        conn = db.open_db()
        try:
            out = curriculum.summary(conn, app.state.catalog)
            if out:
                out["pictures"] = session.stage_pictures(conn, app.state.catalog, _lang(read_profile()))
        finally:
            conn.close()
        return out or {"curriculum": None}

    # ---------- every course, read-only: the Book and Podcast navigator (2026-12-12) ----------
    # Listing a course, opening its lessons or previewing a chapter never changes the active course and
    # writes nothing; only "Study this course" does, through POST /api/settings {"curriculum": id}.

    def _course_or_404(cid: str):
        cur = curriculum.usable(app.state.catalog).get(cid)
        if cur is None:
            raise HTTPException(404, "no such course")
        return cur

    @app.get("/api/courses")
    def get_courses():
        return curriculum.catalogue(app.state.catalog)

    @app.get("/api/courses/{cid}")
    def get_course(cid: str):
        cur = _course_or_404(cid)
        conn = db.open_db()
        try:
            out = curriculum.summary(conn, app.state.catalog, cur=cur)
            out["pictures"] = session.stage_pictures(conn, app.state.catalog, _lang(read_profile()), cur=cur)
        finally:
            conn.close()
        return out

    @app.get("/api/courses/{cid}/chapters/{stage_id}")
    def preview_chapter(cid: str, stage_id: str):
        """A chapter of any course, to read ahead: no read, check or practice is recorded."""
        cur = _course_or_404(cid)
        conn = db.open_db()
        try:
            out = session.chapter_view(conn, app.state.catalog, _lang(read_profile()), stage_id, cur=cur)
        finally:
            conn.close()
        if out is None:
            raise HTTPException(404, "this stage has no chapter")
        act = curriculum.active(app.state.catalog)
        return out | {"preview": True, "active": act is not None and act.id == cur.id, "course_title": cur.title.model_dump()}

    @app.get("/api/practise")
    def get_practise(stage: str | None = None):
        """How many cards each practice choice has waiting (the Practise screen's tiles)."""
        conn = db.open_db()
        try:
            return session.choice_counts(conn, app.state.catalog, _lang(read_profile()), stage)
        finally:
            conn.close()

    @app.get("/api/practise/round")
    def get_round(keys: str | None = None, has_voice: bool = False):
        """Practise's quick round: up to five questions to answer at once. Read-only: the session is
        opened by the first answer (POST /api/session, kind "round"). keys=a,b: a retry of exactly those."""
        conn = db.open_db()
        try:
            return session.round_preview(conn, app.state.catalog, _lang(read_profile()), has_voice,
                                         [k for k in keys.split(",") if k] if keys is not None else None)
        finally:
            conn.close()

    @app.get("/api/curriculum/stages/{stage_id}")
    def get_stage(stage_id: str):
        lang = _lang(read_profile())
        conn = db.open_db()
        try:
            out = session.stage_detail(conn, app.state.catalog, lang, stage_id)
        finally:
            conn.close()
        if out is None:
            raise HTTPException(404, "no such stage")
        return out

    @app.post("/api/curriculum/stages/{stage_id}/check")
    def stage_check(stage_id: str):
        lang = _lang(read_profile())
        conn = db.open_db()
        try:
            return curriculum.start_check(conn, app.state.catalog, stage_id, lang)
        except ValueError as e:
            raise HTTPException(409, str(e))
        finally:
            conn.close()

    # ---------- chapters: read first, then practise (phase 5c) ----------

    def _chapter_or_404(conn, stage_id: str):
        cur = curriculum.active(app.state.catalog)
        ch = app.state.catalog.chapter(cur.id, stage_id) if cur else None
        if ch is None:
            raise HTTPException(404, "this stage has no chapter")
        return cur, ch

    @app.get("/api/chapters/{stage_id}")
    def get_chapter(stage_id: str):
        lang = _lang(read_profile())
        conn = db.open_db()
        try:
            cur = curriculum.active(app.state.catalog)
            ch = app.state.catalog.chapter(cur.id, stage_id) if cur else None
            if ch is not None and stage_id in [s.id for s in cur.stages]:
                curriculum.mark_read(conn, cur.id, stage_id, ch.version)  # opened
            out = session.chapter_view(conn, app.state.catalog, lang, stage_id)
        finally:
            conn.close()
        if out is None:
            raise HTTPException(404, "this stage has no chapter")
        return out

    @app.post("/api/chapters/{stage_id}/progress")
    def chapter_progress(stage_id: str, body: ChapterProgressIn):
        conn = db.open_db()
        try:
            cur, ch = _chapter_or_404(conn, stage_id)
            if body.section is not None and not 0 <= body.section < len(ch.sections):
                raise HTTPException(422, "no such section")
            return curriculum.mark_read(conn, cur.id, stage_id, ch.version, body.section, body.finished)
        finally:
            conn.close()

    @app.post("/api/chapters/{stage_id}/checks")
    def chapter_checks(stage_id: str, body: ChapterChecksIn):
        lang = _lang(read_profile())
        conn = db.open_db()
        try:
            return session.chapter_checks(conn, app.state.catalog, lang, stage_id, body.items)
        except ValueError as e:
            raise HTTPException(404, str(e))
        finally:
            conn.close()

    @app.post("/api/chapters/{stage_id}/practice")
    def chapter_practice(stage_id: str, body: ChapterPracticeIn):
        lang = _lang(read_profile())
        conn = db.open_db()
        try:
            return session.chapter_practice(conn, app.state.catalog, lang, stage_id,
                                            max(2, min(60, body.minutes or _minutes(read_profile()))), body.has_voice)
        except ValueError as e:
            raise HTTPException(404, str(e))
        finally:
            conn.close()

    @app.post("/api/chapters/{stage_id}/flag")
    def chapter_flag(stage_id: str, body: ChapterFlagIn):
        if paths.DEMO:  # there is no coach to read it
            return {"flag_id": None, "demo": True}
        conn = db.open_db()
        try:
            cur, ch = _chapter_or_404(conn, stage_id)
            if not 0 <= body.section < len(ch.sections):
                raise HTTPException(422, "no such section")
            with conn:
                row = conn.execute("INSERT INTO flags(ts, item_key, reason, note) VALUES (?, ?, ?, ?)",
                                   (db.now(), f"chapter:{cur.id}/{stage_id}#{body.section}", body.reason,
                                    (body.note or "")[:500] or None))
        finally:
            conn.close()
        return {"flag_id": row.lastrowid}

    @app.get("/api/words")
    def get_words():
        lang = _lang(read_profile())
        conn = db.open_db()
        try:
            return session.word_list(conn, app.state.catalog, lang)
        finally:
            conn.close()

    @app.get("/api/word")
    def get_word(key: str):
        """One word's details for the Words screen (its keys hold a slash, so it is a query parameter)."""
        conn = db.open_db()
        try:
            out = session.word_detail(conn, app.state.catalog, _lang(read_profile()), key)
        finally:
            conn.close()
        if out is None:
            raise HTTPException(404, "no such word")
        return out

    @app.get("/api/verbs")
    def get_verbs():
        lang = _lang(read_profile())
        conn = db.open_db()
        try:
            return session.verb_table(conn, app.state.catalog, lang)
        finally:
            conn.close()

    # ---------- the Progress screen ----------

    @app.get("/api/progress")
    def progress_view():
        """The learner's record as a dashboard (src/oknos/progress.py)."""
        profile = read_profile()
        conn = db.open_db()
        try:
            out = progress.view(conn, app.state.catalog, _lang(profile), profile)
            out["stats"] = session.home_stats(conn, app.state.catalog, _lang(profile))
        finally:
            conn.close()
        return out

    # ---------- exam mode ----------

    def _exam_step(conn, profile, lang, ready, prog=None, mocks=None, candidates=None):
        """The next step and the road of level tests, from what the caller already has."""
        prog = prog if prog is not None else curriculum.progress(conn, app.state.catalog)
        mocks = mocks or {"defined": mock.definitions(app.state.catalog), "runs": mock.runs(conn, app.state.catalog)}
        if candidates is None:
            candidates = plan.inputs(conn, profile, ready)["candidates"]
        road = levels.view(conn, app.state.catalog, prog, mocks["defined"])
        step = nextstep.decide(conn, app.state.catalog, profile, prog=prog, ready=ready, levels=road,
                               defs=mocks["defined"], runs=mocks["runs"], candidates=candidates,
                               next_action=curriculum.next_action(prog, "", 0), ui_lang=lang)
        return step, road

    @app.post("/api/levels/{level_id}/count-done")
    def level_count_done(level_id: str):
        """A level test passed early: count its lessons done, on the learner's tap only."""
        if paths.DEMO:
            raise HTTPException(403, "not in the demo")
        conn = db.open_db()
        try:
            prog = curriculum.progress(conn, app.state.catalog)
            try:
                added = levels.count_done(conn, app.state.catalog, prog, level_id)
            except ValueError as e:
                raise HTTPException(409, str(e))
            return {"level": level_id, "counted": added}
        finally:
            conn.close()

    @app.get("/api/exam")
    def exam_view():
        """Everything the exam screen shows: readiness against both pass rules, coverage, the
        plan with planned against done, the next dates, mocks and exam technique."""
        profile = read_profile()
        lang = _lang(profile)
        _sync_coach_files()
        conn = db.open_db()
        try:
            mock.expire(conn, app.state.catalog)
            ready = readiness.all_readiness(conn, app.state.catalog)
            cover = readiness.all_coverage(conn, app.state.catalog, lang)
            progress = plan.progress(conn, app.state.catalog)
            pinputs = plan.inputs(conn, profile, ready)
            mocks = {"defined": mock.definitions(app.state.catalog), "runs": mock.runs(conn, app.state.catalog)}
            prog = curriculum.progress(conn, app.state.catalog)
            try:  # the one next step (docs/design/EXAM-AND-LEVEL-TESTS.md §7.2); the screen opens without it
                step, road = _exam_step(conn, profile, lang, ready, prog=prog, mocks=mocks, candidates=pinputs["candidates"])
            except Exception:
                log.exception("next step")
                step, road = None, levels.view(conn, app.state.catalog, prog, mocks["defined"])
            here = nextstep.position(prog)
        finally:
            conn.close()
        mocks["official"] = official.overview(app.state.catalog, mocks["defined"], mocks["runs"])
        bps = exams.tracked(profile)
        return {
            "next_step": step,
            "levels": road,
            "position": {k: here[k] for k in ("id", "order", "title", "level")} if here else None,
            "stages_total": len(prog.stages) if prog else None,
            "today": db.today().isoformat(),
            "target_exam": profile.get("target_exam"),
            "exams": [{"id": bp.id, "short": bp.short, "title": bp.title.model_dump(), "level": bp.level,
                       "checked_at": bp.checked_at, "pass_rule": bp.pass_rule.model_dump(),
                       "sessions_note": bp.sessions_note.model_dump() if bp.sessions_note else None,
                       "units": [{"id": u.id, "title": u.title.model_dump(), "points": u.points, "minutes": u.minutes,
                                  "marked_by": u.marked_by, "technique": u.technique.model_dump(),
                                  "note": u.note.model_dump() if u.note else None,
                                  "tasks": [{"id": t.id, "title": t.title.model_dump(), "points": t.points,
                                             "questions": t.questions, "points_verified": t.points_verified}
                                            for t in u.tasks]} for u in bp.units],
                       "readiness": ready.get(bp.id), "coverage": cover.get(bp.id)} for bp in bps.values()],
            "plan": progress,
            "plan_inputs": {k: pinputs[k] for k in ("budget_minutes_week", "pace", "candidates",
                                                     "exams_without_announced_date", "watch_checked_at")},
            "dates": coachfiles.next_dates(db.today(), limit=4),
            "mocks": mocks,
        }

    def _mock_call(fn):
        conn = db.open_db()
        try:
            return fn(conn)
        except mock.MockError as e:
            raise HTTPException(409, str(e))
        finally:
            conn.close()

    @app.post("/api/mocks/{mock_id}/start")
    def mock_start(mock_id: str):
        return _mock_call(lambda conn: mock.run_view(conn, app.state.catalog,
                                                     mock.start_run(conn, app.state.catalog, mock_id)))

    @app.get("/api/mock-runs/{run_id}")
    def mock_run(run_id: int):
        _sync_coach_files()
        return _mock_call(lambda conn: mock.run_view(conn, app.state.catalog, run_id))

    @app.post("/api/mock-runs/{run_id}/sections/{unit}")
    def mock_section_start(run_id: int, unit: str):
        def go(conn):
            mock.expire(conn, app.state.catalog)
            sid = mock.start_section(conn, app.state.catalog, run_id, unit, _lang(read_profile()))
            return mock.section_view(conn, sid)
        return _mock_call(go)

    @app.get("/api/mock-sections/{section_id}")
    def mock_section(section_id: int):
        def go(conn):
            mock.expire(conn, app.state.catalog)
            return mock.section_view(conn, section_id)
        return _mock_call(go)

    @app.get("/api/mock-sections/{section_id}/review")
    def mock_section_review(section_id: int):
        """A closed section's questions with the right answers and why (never while it is open)."""
        def go(conn):
            review = mock.section_review(conn, app.state.catalog, section_id)
            if review is None:
                raise mock.MockError("the section is still open")
            return {"section_id": section_id, "items": review}
        return _mock_call(go)

    @app.post("/api/mock-sections/{section_id}/answer")
    def mock_answer(section_id: int, body: MockAnswerIn):
        return _mock_call(lambda conn: mock.save_answer(conn, app.state.catalog, section_id, body.item_key, body.response))

    @app.post("/api/mock-sections/{section_id}/close")
    def mock_close(section_id: int, body: MockCloseIn):
        def go(conn):
            # This section first, as the page says (handed in, or its clock reached 0); then any
            # other section that ran out with nobody there.
            mock.close_section(conn, app.state.catalog, section_id, body.by)
            mock.expire(conn, app.state.catalog)
            return mock.section_view(conn, section_id)
        return _mock_call(go)

    @app.post("/api/mock-runs/{run_id}/abandon")
    def mock_abandon(run_id: int):
        def go(conn):
            mock.abandon(conn, app.state.catalog, run_id)
            return mock.run_view(conn, app.state.catalog, run_id)
        return _mock_call(go)

    @app.post("/api/lookup")
    def do_lookup(body: LookupIn):
        lang = body.ui_lang or _lang(read_profile())
        entries, how = app.state.lookup.find(body.word)
        conn = db.open_db()
        try:
            with conn:
                conn.execute(
                    "INSERT INTO lookups(ts, item_key, word, found) VALUES (?, ?, ?, ?)",
                    (db.now(), body.item_key, body.word[:80], entries[0].item_key if entries else None),
                )
                # Tapping a word signals it was not known (unless the match is ambiguous).
                sure = how in ("exact", "accents") or (how in ("stem", "form") and len(entries) == 1)
                # only real items have a review schedule (function words such as την are not items)
                if (entries and sure and entries[0].item_key != body.item_key
                        and entries[0].item_key in app.state.catalog.items):
                    scheduler.lookup_signal(conn, entries[0].item_key)
        finally:
            conn.close()
        return lookup.as_json(entries, how, lang)

    @app.post("/api/flag")
    def flag(body: FlagIn):
        if body.item_key not in app.state.catalog.items:
            raise HTTPException(404, f"unknown item {body.item_key}")
        if paths.DEMO:  # there is no coach to read it
            return {"flag_id": None, "demo": True}
        conn = db.open_db()
        try:
            with conn:
                cur = conn.execute("INSERT INTO flags(ts, item_key, reason, note) VALUES (?, ?, ?, ?)",
                                   (db.now(), body.item_key, body.reason, (body.note or "")[:500] or None))
        finally:
            conn.close()
        return {"flag_id": cur.lastrowid}

    # ---------- the chat beside the app (src/oknos/chat.py) ----------

    @app.get("/api/chat/status")
    def chat_status():
        profile = read_profile()
        out = chat_mod.status(profile)
        return out if paths.DEMO else out | {"voice": voicechat_mod.status(profile)}

    @app.get("/api/chat/threads")
    def chat_threads():
        _not_in_demo()
        return {"threads": chat_mod.threads()}

    @app.get("/api/chat/threads/{thread_id}")
    def chat_thread(thread_id: str):
        _not_in_demo()
        try:
            return chat_mod.load(thread_id)
        except KeyError:
            raise HTTPException(404, "no such conversation") from None

    @app.delete("/api/chat/threads/{thread_id}")
    def chat_delete(thread_id: str, request: Request):
        _not_in_demo()
        _same_origin(request)
        try:
            chat_mod.delete(thread_id)
        except KeyError:
            raise HTTPException(404, "no such conversation") from None
        return {"deleted": thread_id}

    @app.post("/api/chat")
    def chat_send(body: ChatIn, request: Request):
        _not_in_demo()
        _same_origin(request)
        message = body.message.strip()
        if not message or len(message) > 4000:
            raise HTTPException(422, "the message is empty or too long")
        profile = read_profile()
        lang = _lang(profile)
        if body.thread_id:
            try:
                thread = chat_mod.load(body.thread_id)
            except KeyError:
                raise HTTPException(404, "no such conversation") from None
        else:
            agent, _ = chat_mod.pick(profile)
            thread = chat_mod.new_thread(agent or "claude")
        stream = chat_mod.turn(thread, message, body.context or {}, catalog=app.state.catalog,
                               profile=profile, lang=lang)
        return StreamingResponse(stream, media_type="application/x-ndjson",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.post("/api/chat/stop")
    def chat_stop(body: ChatStopIn, request: Request):
        _same_origin(request)
        return {"stopped": chat_mod.stop(body.thread_id)}

    # ---------- the voice chat: Codex's realtime voice (src/oknos/voicechat.py) ----------

    def _screen(context: dict | None, lang: str) -> str:
        conn = db.open_db()
        try:
            return chat_mod.describe(context or {}, app.state.catalog, conn, lang)
        finally:
            conn.close()

    @app.post("/api/voicechat/start")
    def voice_start(body: VoiceStartIn, request: Request):
        _not_in_demo()
        _same_origin(request)
        profile = read_profile()
        lang = _lang(profile)
        conn = db.open_db()
        try:
            lesson = chat_mod.lesson_title(conn, app.state.catalog, lang)
        finally:
            conn.close()
        ctx = body.context or {}
        try:
            return voicechat_mod.start(_screen(ctx, lang), profile=profile, lesson=lesson, lang=lang,
                                       thread_id=body.thread_id, label=str(ctx.get("label") or "")[:120])
        except voicechat_mod.VoiceError as e:
            logging.getLogger("oknos").warning("voice chat did not start: %s", e)
            raise HTTPException(409 if e.code in ("busy", "consent") else 503, e.code) from None

    @app.get("/api/voicechat/events")
    def voice_events():
        _not_in_demo()
        return StreamingResponse(voicechat_mod.events(), media_type="application/x-ndjson",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.post("/api/voicechat/audio", status_code=204)
    async def voice_audio(request: Request):
        # the microphone, a tenth of a second at a time: 24 kHz mono PCM16, sent on to Codex
        _not_in_demo()
        _same_origin(request)
        data = await request.body()
        if not data or len(data) > 96_000 or len(data) % 2:
            raise HTTPException(422, "send 16-bit mono audio, at most two seconds a time")
        if not voicechat_mod.hear(data):
            raise HTTPException(409, "no voice chat is running")

    @app.post("/api/voicechat/context")
    def voice_context(body: VoiceContextIn, request: Request):
        _not_in_demo()
        _same_origin(request)
        return {"told": voicechat_mod.tell(_screen(body.context, _lang(read_profile())))}

    @app.post("/api/voicechat/stop")
    def voice_stop(request: Request):
        _same_origin(request)
        return voicechat_mod.stop() or {}

    # ---------- the coach's runs: the Koç screen (src/oknos/actions.py, jobs.py) ----------

    @app.get("/api/coach")
    def coach_catalogue():
        conn = db.open_db()
        try:
            data = actions_mod.catalogue(conn, app.state.catalog)
        finally:
            conn.close()
        if paths.DEMO:  # the demo shows what the coach can do; nothing runs
            data |= {"demo": True, "running": None, "jobs": [], "inbox": [], "suggest": None}
            for row in data["actions"]:
                row |= {"ready": False, "missing": ["demo"], "last": None}
        return data

    def _action_error(e: actions_mod.ActionError):
        msg = str(e)
        raise HTTPException(409 if msg == "busy" else 422, msg)

    @app.post("/api/coach/{action_id}/preview")
    def coach_preview(action_id: str, body: ActionIn, request: Request):
        _not_in_demo()
        _same_origin(request)
        conn = db.open_db()
        try:
            facts = actions_mod.preview(actions_mod.get(action_id), body.input, conn, app.state.catalog)
        except actions_mod.ActionError as e:
            _action_error(e)
        except podcast.PodcastError as e:
            raise HTTPException(422, str(e)) from None
        finally:
            conn.close()
        facts["busy"] = jobs_mod.busy()
        return facts

    @app.post("/api/coach/{action_id}/start")
    def coach_start(action_id: str, body: ActionIn, request: Request):
        """Start a run. Only the app's own page, after the learner's tap on the confirm sheet."""
        _not_in_demo()
        _same_origin(request)
        try:
            a = actions_mod.get(action_id)
            if a.kind == "agent" and not actions_mod.agent_name():
                raise actions_mod.ActionError("no agent (Claude Code or Codex) on this computer")
            return jobs_mod.start(action_id, body.input, origin=request.headers.get("x-oknos-from") or "app")
        except actions_mod.ActionError as e:
            _action_error(e)

    @app.get("/api/jobs")
    def jobs_list():
        if paths.DEMO:
            return {"running": None, "jobs": []}
        return {"running": jobs_mod.busy(), "jobs": jobs_mod.recent(20)}

    @app.get("/api/jobs/{job_id}")
    def job_one(job_id: str):
        _not_in_demo()
        try:
            return jobs_mod.public(jobs_mod._fresh(jobs_mod.load(job_id)))
        except KeyError:
            raise HTTPException(404, "no such run") from None

    @app.post("/api/jobs/{job_id}/stop")
    def job_stop(job_id: str, request: Request):
        _not_in_demo()
        _same_origin(request)
        try:
            return {"stopped": jobs_mod.stop(job_id)}
        except KeyError:
            raise HTTPException(404, "no such run") from None

    @app.post("/api/schedules/{skill}")
    def schedule_set(skill: str, body: ScheduleIn, request: Request):
        """Turn a scheduled run on (at a time) or off: the operating system's scheduler, after the learner's yes."""
        _not_in_demo()
        _same_origin(request)
        if skill not in scheduling.SKILLS:
            raise HTTPException(404, "only daily-prep and watch can be scheduled")
        try:
            if body.on:
                # A scheduled run never uses Antigravity unless named on the command line (its weekly quota is small).
                agent = "claude" if paths.env("AGENT_CMD") else scheduling.runs_agent(None, scheduled=True)
                if not agent:
                    raise HTTPException(422, "no agent (Claude Code or Codex) on this computer")
                every = "week" if skill == "watch" else "day"
                text = scheduling.add(skill, every, body.at or ("18:00" if skill == "watch" else "18:30"),
                                      body.day or ("MON" if skill == "watch" else None), agent)
            else:
                text = scheduling.remove(skill)
        except (ValueError, RuntimeError, OSError) as e:
            raise HTTPException(422, f"could not change the schedule: {e}") from None
        return {"done": text, "schedule": scheduling.describe()}

    @app.get("/api/inbox")
    def inbox_list():
        _not_in_demo()
        return {"files": [{"name": p.name, "bytes": p.stat().st_size, "extract": actions_mod._brief(extract_mod.cached(p))}
                          for p in extract_mod.inbox_files()]}

    @app.post("/api/inbox")
    async def inbox_upload(request: Request, name: str = "upload"):
        """A file the learner brings (a photo of a letter, a PDF, a handout), sent as the raw body. It stays in
        learner/inbox/; its text is extracted on this computer in the background (`oknos extract`)."""
        _not_in_demo()
        _same_origin(request)
        clean = Path(name).name.strip().replace("\\", "_")
        stem, ext = Path(clean).stem, Path(clean).suffix.lower()
        if ext not in extract_mod.SUPPORTED:
            hint = extract_mod.UNSUPPORTED_HINT.get(ext, "photos, PDF, Word, Excel, PowerPoint, text or CSV files")
            raise HTTPException(415, hint)
        stem = "".join(c if c.isalnum() or c in "-_ ." else "_" for c in stem).strip(" .")[:60] or "upload"
        data = await request.body()
        if not data:
            raise HTTPException(422, "the file is empty")
        if len(data) > INBOX_MAX_BYTES:
            raise HTTPException(413, "the file is too large (25 MB at most)")
        folder = coachfiles.inbox_dir()
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / f"{stem}{ext}"
        n = 2
        while target.exists():
            target = folder / f"{stem}-{n}{ext}"
            n += 1
        target.write_bytes(data)

        def work():
            try:
                extract_mod.extract(target)
            except Exception:  # noqa: BLE001 - the agent reads the file itself then
                log.exception("extract %s", target.name)
        threading.Thread(target=work, daemon=True).start()
        return {"name": target.name, "bytes": len(data)}

    @app.delete("/api/inbox/{name}")
    def inbox_remove(name: str, request: Request):
        """The learner takes back a file they brought by mistake (only from the inbox, never from done/)."""
        _not_in_demo()
        _same_origin(request)
        target = coachfiles.inbox_dir() / Path(name).name
        if not target.is_file() or target.name.startswith("."):
            raise HTTPException(404, "no such file")
        target.unlink()
        return {"removed": target.name}

    @app.post("/api/reload")
    def reload():
        """Reload content packs (the coach calls this after writing a pack)."""
        _not_in_demo()
        fresh = reload_content()
        return {"packs": len(fresh.packs), "items": len(fresh.items), "problems": fresh.problems[:50]}

    @app.api_route("/packs/{pack_id}/audio/{name:path}", methods=["GET", "HEAD"])
    def pack_audio(pack_id: str, name: str):
        pack = next((p for p in app.state.catalog.packs if p.id == pack_id), None)
        if pack is None:
            raise HTTPException(404, "unknown pack")
        base = (pack.path / "audio").resolve()
        target = (base / name).resolve()
        if base not in target.parents or not target.is_file():
            raise HTTPException(404, "no such audio file")
        return FileResponse(target)

    @app.api_route("/pictures/{pack_id}/{name}", methods=["GET", "HEAD"])
    def pack_picture(pack_id: str, name: str):
        """A word's picture (phase 9), from the pack's pictures/ folder."""
        pack = next((p for p in app.state.catalog.packs if p.id == pack_id), None)
        if pack is None:
            raise HTTPException(404, "unknown pack")
        base = (pack.path / "pictures").resolve()
        target = (base / name).resolve()
        if base not in target.parents or not target.is_file() or target.suffix not in (".webp", ".png", ".svg"):
            raise HTTPException(404, "no such picture")
        kind = {".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml"}[target.suffix]
        return FileResponse(target, media_type=kind, headers={"Cache-Control": "max-age=86400"})

    # ---------- speech made ahead of time (phase 10, src/oknos/voice.py) ----------

    @app.api_route("/voice", methods=["GET", "HEAD"])
    def voice_clip(r: str = "f", t: str = ""):
        """The made clip for a text in a voice (f or m); 404 means: use the browser's voice."""
        if r not in voice.ROLES or not t.strip():
            raise HTTPException(404, "no clip")
        target = voice.find(t, r)  # the learner's own clip, else the shipped one
        if target is None:
            raise HTTPException(404, "no clip")
        return FileResponse(target, media_type="audio/mpeg", headers={"Cache-Control": "max-age=86400"})

    @app.get("/api/voice")
    def voice_status(brief: bool = False):
        if brief:  # what every screen needs at start: are there clips at all
            return {"files": len(voice.read_index()) + len(voice.shipped())}
        return voice.status(app.state.catalog)

    @app.api_route("/voice-sample/{name}", methods=["GET", "HEAD"])
    def voice_sample_file(name: str):
        base = (voice.voice_dir() / "samples").resolve()
        target = (base / name).resolve()
        if base not in target.parents or target.suffix != ".mp3" or not target.is_file():
            raise HTTPException(404, "no sample")
        return FileResponse(target, media_type="audio/mpeg")

    @app.post("/api/voice/sample")
    def voice_sample(body: VoiceSampleIn):
        """Make the test sentences now with one provider (sends only those two sentences to it)."""
        _not_in_demo()
        if body.provider not in voice.providers():
            raise HTTPException(404, "unknown provider")
        try:
            path = voice.make_sample(body.provider, body.role)
        except voice.Refused as e:
            raise HTTPException(409, str(e))
        return {"url": f"/voice-sample/{path.name}"}

    @app.post("/api/voice/order")
    def voice_order(body: VoiceOrderIn):
        if paths.DEMO:
            return voice.status(app.state.catalog)
        known = voice.providers()
        chosen = [p for p in dict.fromkeys(body.providers) if p in known]
        profile = read_profile()
        write_profile({"voice": {**(profile.get("voice") or {}), "providers": chosen}})
        return voice.status(app.state.catalog)

    @app.api_route("/audio-cache/{pack_id}/{item_id}", methods=["GET", "HEAD"])
    def cached_audio(pack_id: str, item_id: str):
        """Listening audio pre-generated by the coach (scripts/make_audio.py) into learner/audio/."""
        base = paths.audio_cache_dir().resolve()
        for ext in (".mp3", ".wav", ".ogg"):
            target = (base / pack_id / f"{item_id}{ext}").resolve()
            if base in target.parents and target.is_file():
                return FileResponse(target)
        raise HTTPException(404, "no pre-generated audio")

    # ---------- the films of the Oknos myth (docs/brand/animations/, src/oknos/films.py) ----------

    @app.get("/api/films")
    def films_list():
        return films.listing()

    @app.post("/api/films/welcome")
    def films_welcome_seen(body: WelcomeIn):
        """The welcome film ended or was skipped: it is not shown again."""
        if paths.DEMO:  # the visitor's browser remembers it
            return {films.PROFILE_KEY: None, "how": body.how}
        profile = read_profile()
        if not profile.get(films.PROFILE_KEY):
            profile = write_profile({films.PROFILE_KEY: db.today().isoformat()})
        return {films.PROFILE_KEY: profile[films.PROFILE_KEY], "how": body.how}

    @app.api_route("/films/{name:path}", methods=["GET", "HEAD"])
    def film_file(name: str):
        """A film's page, its player, or one of its pictures and sounds, from docs/brand/animations/."""
        target = films.file_for(name)
        if target is None:
            raise HTTPException(404, "no such film file")
        cache = {} if target.suffix in (".html", ".js", ".css") else {"Cache-Control": "max-age=86400"}
        return FileResponse(target, media_type=films.MEDIA_TYPES[target.suffix], headers=cache)

    # ---------- podcast lessons (learner/podcasts/, src/oknos/podcast.py, docs/PODCASTS.md) ----------

    @app.get("/api/podcasts")
    def podcasts_list():
        from oknos.podcast_material import learner_lang

        lang = learner_lang(read_profile())
        episodes = podcast.listing()
        # A chapter episode whose script names no course belongs to the one course that has its stage;
        # with two such courses (b1-bridge) it stays unplaced rather than guessed.
        owners: dict[str, list[str]] = {}
        for c in curriculum.usable(app.state.catalog).values():
            for s in c.stages:
                owners.setdefault(s.id, []).append(c.id)
        for m in episodes:
            if m.get("kind") == "chapter" and m.get("stage") and not m.get("curriculum") and len(owners.get(m["stage"], [])) == 1:
                m["curriculum"] = owners[m["stage"]][0]
            # a review's lessons: only those a course here still has (a course gone, a lesson renamed: no link)
            m["covers"] = [c for c in m.get("covers") or [] if isinstance(c, dict)
                           and c.get("curriculum_id") in owners.get(c.get("stage_id"), [])]
        stages: dict[str, str] = {}
        for m in reversed(episodes):  # oldest first: the newest episode in the learner's language wins
            if m.get("kind") == "chapter" and m.get("stage") and (m["lang"] == lang or m["stage"] not in stages):
                stages[m["stage"]] = m["id"]
        conn = db.open_db()
        try:
            heard = listens.all_listens(conn)
        finally:
            conn.close()
        # what was listened to, against each episode's current rendering (phone and computer agree)
        mine = {m["id"]: listens.status(heard[m["id"]], m.get("rendered")) for m in episodes if m["id"] in heard}
        return {"episodes": episodes, "lang": lang, "by_stage": stages, "listens": mine}

    @app.post("/api/podcasts/{pid}/listen")
    def podcast_listen(pid: str, body: ListenIn):
        """Where the learner is in an episode, and whether they listened to it: never an answer, never mastery."""
        meta = podcast.episode(pid) if podcast.ID.match(pid) else None
        if meta is None:
            raise HTTPException(404, "no such episode")
        conn = db.open_db()
        try:
            row = listens.record(conn, pid, body.event, body.position, body.rendered or meta.get("rendered"), body.listened_at)
        except ValueError as e:
            raise HTTPException(422, str(e))
        finally:
            conn.close()
        return listens.status(row, meta.get("rendered"))

    @app.get("/api/podcasts/{pid}")
    def podcast_one(pid: str):
        meta = podcast.episode(pid) if podcast.ID.match(pid) else None
        if meta is None:
            raise HTTPException(404, "no such episode")
        return meta

    @app.api_route("/podcasts/{pid}.mp3", methods=["GET", "HEAD"])
    def podcast_audio(pid: str):
        """The episode's mp3; FileResponse answers range requests, so a phone can seek."""
        target = podcast.audio_file(pid)
        if target is None:
            raise HTTPException(404, "no such episode")
        return FileResponse(target, media_type="audio/mpeg", headers={"Cache-Control": "no-cache"})

    app.mount("/", StaticFiles(directory=paths.WEB_DIR, html=True), name="web")
    return app
