"""What a personal podcast episode is written from (phase 11, docs/PODCASTS.md, "Personal episodes").

`oknos podcast material daily|weekly` prints one JSON document for the agent (the `podcast` skill,
run by `daily-prep`): the words due on the episode's day and the weak ones, with their meanings and an
example sentence; the recent mistakes with the right answer; the words met lately; the current lesson;
the words and verbs the learner has met (for the story); and the last personal episodes, so the next
one does not repeat them. It reads the database and writes nothing: listening is not answering.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import date, timedelta

from oknos import curriculum, db, greek, paths, podcast, report, scheduler
from oknos.checking import meaning
from oknos.packs import Catalog, FormItem, VocabItem

# Reading cards (letters, letter pairs) are vocab items but not words to talk about.
NOT_WORDS = {"open-alphabet"}

# Minutes an episode aims at, and how many words it can carry (docs/PODCASTS.md).
TARGET = {"daily": {"minutes": [10, 20], "due": 12, "weak": 6, "mistakes": 4, "new": 10, "window": 2},
          "weekly": {"minutes": [20, 30], "due": 20, "weak": 10, "mistakes": 10, "new": 25, "window": 7}}


def learner_lang(profile: dict) -> str:
    """The language a learner's episodes explain in: podcast.lang, else the app's language."""
    lang = (profile.get("podcast") or {}).get("lang") or profile.get("ui_lang") or "en"
    return lang if lang in ("tr", "en") else "en"


def episode_id(kind: str, day: date, lang: str) -> str:
    """daily.2026-11-25.tr; weekly.2026-w48.tr (the ISO week of the day it is for)."""
    if kind == "weekly":
        year, week, _ = day.isocalendar()
        return f"weekly.{year}-w{week:02d}.{lang}"
    return f"daily.{day.isoformat()}.{lang}"


def next_kind(profile: dict, day: date) -> tuple[str | None, str]:
    """Which personal episode is due for `day` (usually tomorrow), from podcast.personal in the profile.

    A daily one Monday to Friday, the weekly one on Saturday (it covers the weekend); with only daily, every
    day. On Sunday the weekly one is still made when its week has none (a Saturday run that missed it).
    Decided here, not by the agent: a prep run once made a daily for a Saturday (2026-12-04).
    """
    personal = (profile.get("podcast") or {}).get("personal") or {}
    if not isinstance(personal, dict):
        personal = {"daily": bool(personal)}
    daily, weekly = bool(personal.get("daily")), bool(personal.get("weekly"))
    wd = day.weekday()  # Monday 0 … Sunday 6
    if not (daily or weekly):
        return None, "podcast.personal is off: no personal episodes"
    if weekly and wd >= 5:
        if wd == 5:
            return "weekly", "Saturday: the weekly episode, for the weekend"
        pid = episode_id("weekly", day, learner_lang(profile))
        if not (paths.learner_dir() / "podcasts" / pid / "script.json").is_file():
            return "weekly", "Sunday, and this week's weekly episode was never made"
        return None, "Sunday: the weekend's weekly episode is already made"
    if daily and (wd < 5 or not weekly):
        return "daily", "a weekday" if wd < 5 else "every day (no weekly episode)"
    return None, "only weekly episodes, and the day is not Saturday"


def _word(key: str, item: VocabItem, lang: str, catalog: Catalog, state: scheduler.State | None) -> dict:
    from oknos import session

    learn = session.learn_part(item, lang, catalog)
    out = {"key": key, "el": item.el, "meaning": meaning(item, lang), "level": item.level}
    if item.gender:
        out["gender"] = item.gender
    ex = learn.get("example")
    if ex:
        out["example"] = {"el": ex.get("el"), lang: ex.get(lang) or ex.get("en") or ex.get("tr")}
    if state is not None:
        out |= {"due": state.due_at, "lapses": state.lapses, "ease": round(state.ease, 2), "reps": state.reps}
    return out


def _previous(lang: str, limit: int = 6) -> list[dict]:
    """The last personal episodes' scripts (rendered or not): their ids, days and what they drilled."""
    base = paths.learner_dir() / "podcasts"
    out = []
    if not base.is_dir():
        return out
    for d in base.iterdir():
        f = d / "script.json"
        if not (d.is_dir() and f.is_file() and d.name.split(".", 1)[0] in ("daily", "weekly")):
            continue
        try:
            raw = json.loads(f.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            continue
        if raw.get("lang") != lang:
            continue
        out.append({"id": raw.get("id"), "kind": raw.get("kind"), "date": raw.get("date"),
                    "title": raw.get("title"), "focus": raw.get("focus", [])})
    out.sort(key=lambda r: r.get("date") or "", reverse=True)
    return out[:limit]


def material(conn: sqlite3.Connection, catalog: Catalog, kind: str, day: date, profile: dict) -> dict:
    if kind not in TARGET:
        raise ValueError(f"kind must be daily or weekly, not {kind!r}")
    lang = learner_lang(profile)
    want = TARGET[kind]
    today = db.today()  # usually the day before the episode's day: it is written ahead
    states = scheduler.all_states(conn)
    vocab = {k: e[1] for k, e in catalog.items.items() if isinstance(e[1], VocabItem) and e[1].status == "ok"
             and k.split("/", 1)[0] not in NOT_WORDS}

    # Due on the episode's day (or in its week). Only scheduled words: met in a session or tapped. A word
    # never met is the session's learn card, not the podcast's.
    until = (day + timedelta(days=6 if kind == "weekly" else 0)).isoformat()
    due_keys = [k for k, s in states.items() if k in vocab and s.due_at <= until]
    weakness = lambda k: (-states[k].lapses, states[k].ease, states[k].due_at)  # noqa: E731
    due_keys.sort(key=weakness)
    due = [_word(k, vocab[k], lang, catalog, states[k]) for k in due_keys[:want["due"]]]

    taken = {w["key"] for w in due}
    weak_keys = [k for k, s in states.items() if k in vocab and k not in taken and (s.lapses > 0 or (s.last_score or 1) < 0.6)]
    weak_keys.sort(key=weakness)
    weak = [_word(k, vocab[k], lang, catalog, states[k]) for k in weak_keys[:want["weak"]]]

    # Mistakes: one per item, newest first (the agent teaches the right form; never quotes the answer as theirs).
    mistakes, seen = [], set()
    for m in report.recent_wrong(conn, catalog, today, want["window"], limit=80):
        if m["key"] in seen:
            continue
        seen.add(m["key"])
        mistakes.append({k: m[k] for k in ("key", "type", "given", "right")})
        if len(mistakes) >= want["mistakes"]:
            break

    since = (today - timedelta(days=want["window"] - 1)).isoformat()
    new_keys = [r[0] for r in conn.execute(
        "SELECT item_key FROM attempts GROUP BY item_key HAVING MIN(ts) >= ? ORDER BY MIN(ts) DESC", (since,))]
    new = [_word(k, vocab[k], lang, catalog, states.get(k)) for k in new_keys if k in vocab][:want["new"]]

    met_words = sorted({vocab[k].el for k in states if k in vocab})
    verbs: dict[str, set[str]] = {}
    for k in states:
        e = catalog.items.get(k)
        if e and isinstance(e[1], FormItem) and e[1].cue and e[1].cue.lemma:
            verbs.setdefault(e[1].cue.lemma, set()).add(e[1].cue.tense or "?")

    cur = curriculum.summary(conn, catalog)
    current = None
    if cur:
        c = cur["current"]
        current = {"curriculum": cur["curriculum"], "id": c["id"], "level": c["level"], "title": c["title"],
                   "chapter": c["chapter"], "can_do": c["can_do"], "share": c["share"]}

    # The chapters read lately: when the learner moves faster than an episode a day, the episode should still
    # reach the lesson they are on, not only the old words that fall due.
    titles = {s["id"]: s["title"] for s in (cur or {}).get("stages", [])}
    recent = [{"stage": f["stage"], "title": titles.get(f["stage"]), "finished_at": f["finished_at"]}
              for f in report.pace(conn, catalog, today)["finished"]]

    # Each word's and mistake's lesson: the episode's `covers` are the lessons of the items it really uses.
    prog = _progress(conn, catalog)
    for w in due + weak + new + mistakes:
        w["lesson"] = lesson_of(prog, w["key"])

    pid = episode_id(kind, day, lang)
    script = paths.learner_dir() / "podcasts" / pid / "script.json"
    return {
        "material_version": 1, "kind": kind, "id": pid, "date": day.isoformat(), "lang": lang,
        "exists": script.is_file(), "minutes": want["minutes"], "level": profile.get("level"),
        "current": current, "recent_lessons": recent, "due": due, "due_total": len(due_keys), "weak": weak, "mistakes": mistakes,
        "new": new, "met_words": met_words, "met_verbs": {k: sorted(v) for k, v in sorted(verbs.items())},
        "previous": _previous(lang),
        "rules": ["Listening is not answering: the episode is never exam evidence and moves no review.",
                  "Teach the right form of a mistake; never quote the learner's answer as theirs, never say "
                  "scores, counts, dates of study or anything personal (the text goes to a voice service).",
                  "The story uses met_words and this lesson's words; new words only if explained.",
                  "Put the keys of the words and mistakes the script really uses in its `items`; then "
                  "`oknos podcast covers <id> --write` sets its `covers` (the lessons those items are taught in), "
                  "so the app shows the episode under those lessons. Never link a lesson by date or title."],
    }


# ---------- which lessons a personal episode covers (2026-12-12, the UI redesign §3.5–3.6) ----------
# A daily or weekly review is shown under every lesson it covers. The link comes from what the episode
# actually rehearses: the item keys of the material it used (`items` in its script) map to the lessons
# those items are taught in, in the active course. Never from its date, the current lesson or a word in
# its title. A pool word (an extra, placed by level) has no lesson of its own and links nothing.

def _progress(conn: sqlite3.Connection, catalog: Catalog):
    return curriculum.progress(conn, catalog)


def lesson_of(prog, key: str) -> dict | None:
    """{curriculum_id, stage_id} of the lesson an item is taught in, or None (unplaced, or a pool extra)."""
    if prog is None:
        return None
    idx = prog.assigned.get(key)
    if idx is None or key in prog.pooled:
        return None
    return {"curriculum_id": prog.curriculum.id, "stage_id": prog.curriculum.stages[idx].id}


def _dedupe(covers: list[dict]) -> list[dict]:
    out: list[dict] = []
    for c in covers:
        if c and c not in out:
            out.append(c)
    return out


def covers_from_items(conn: sqlite3.Connection, catalog: Catalog, keys: list[str]) -> tuple[list[dict], list[str]]:
    """(the lessons, in course order and once each; the keys that are no lesson's)."""
    prog = _progress(conn, catalog)
    found, unplaced = [], []
    for k in keys:
        c = lesson_of(prog, k)
        if c is None:
            if k not in unplaced:
                unplaced.append(k)
        else:
            found.append(c)
    if prog is not None:
        order = {s.id: i for i, s in enumerate(prog.curriculum.stages)}
        found.sort(key=lambda c: order.get(c["stage_id"], 0))
    return _dedupe(found), unplaced


def covers_from_focus(conn: sqlite3.Connection, catalog: Catalog, focus: list[str]) -> list[dict]:
    """For an older episode with no `items`: a `focus` entry that is exactly a word of the material, and
    whose every matching item is taught in one and the same lesson, links that lesson. Anything else
    (a grammar point in words, a word of two lessons, a word not in the course) links nothing."""
    prog = _progress(conn, catalog)
    if prog is None:
        return []
    by_word: dict[str, set[tuple[str, str] | None]] = {}
    for k, (pack, item) in catalog.items.items():
        if isinstance(item, VocabItem) and item.status == "ok" and k.split("/", 1)[0] not in NOT_WORDS:
            c = lesson_of(prog, k)
            by_word.setdefault(greek.fold(item.el), set()).add((c["curriculum_id"], c["stage_id"]) if c else None)
    found = []
    for f in focus:
        lessons = by_word.get(greek.fold(f or ""))
        if lessons and len(lessons) == 1 and None not in lessons:
            cid, sid = next(iter(lessons))
            found.append({"curriculum_id": cid, "stage_id": sid})
    order = {s.id: i for i, s in enumerate(prog.curriculum.stages)}
    found.sort(key=lambda c: order.get(c["stage_id"], 0))
    return _dedupe(found)


def link(conn: sqlite3.Connection, catalog: Catalog, pid: str, *, write: bool = False, backfill: bool = False) -> dict:
    """`oknos podcast covers <id>`: the lessons a personal episode covers: those its script names, and those of
    its `items`; with backfill, for a script with neither, those its `focus` names for certain. With write,
    they go into the script (and its rendered episode, which stays fresh: only the links changed)."""
    script = podcast.load(pid)
    named = [c.model_dump() for c in script.covers]
    derived, unplaced = covers_from_items(conn, catalog, script.items) if script.items else ([], [])
    guessed = covers_from_focus(conn, catalog, script.focus) if backfill and not named and not script.items else []
    covers = _dedupe(named + derived + guessed)
    out = {"id": pid, "kind": script.kind, "covers": covers, "named": named, "from_items": derived,
           "from_focus": guessed, "unplaced_items": unplaced, "written": False}
    if write and covers != named:
        podcast.set_covers(pid, covers)
        out["written"] = True
    return out
