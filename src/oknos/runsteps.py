"""The app's own steps around an agent run: what it prepares before, what it decides is due, what it does after.

Until 2026-12-06 a Claude Code run did these itself: it ran `oknos report` and paged through it, validated,
reloaded, built the voice, checked and rendered the podcast and waited for it, and pruned. The cost-reduction
research (docs/AGENT-PLANS.md) found 62% of a daily prep's turns and 47% of its cost in those steps, each turn
re-reading the whole context. The app now does them for every agent, as it already did for Codex, Antigravity
and Copilot, and the agent only writes. `runs.app_steps: false` in profile.json gives the old way back for
Claude Code (the rollback switch, docs/AGENT-PLANS.md "What was changed, and how to undo it").

Nothing here asks the learner anything: what needs their yes stays with the coach's check-in.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

from . import coachfiles, paths

STOCK_LINE = 40          # unseen coach items a session can show: above it, daily prep writes nothing (its skill)
AWAY_DAYS = 3            # days without practice after which daily prep writes at most AWAY_ITEMS
AWAY_ITEMS = 5
FREE_SHARE = 0.8         # a free-tier voice service renders only while this month stays under 80% of its quota


def run_dir() -> Path:
    return coachfiles.coach_dir() / "run"


def _profile() -> dict:
    try:
        data = json.loads(paths.profile_path().read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def oknos(args: list[str], log, out_file: Path | None = None, timeout: int = 600) -> tuple[int, str]:
    """Run one of the app's own commands; its output to out_file (or returned)."""
    env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    cmd = [sys.executable, "-m", "oknos", *args]
    if args[:2] == ["--group", "speech"]:   # transcription needs the speech group: through uv
        cmd = ["uv", "run", "--no-sync", *args]
    try:
        proc = subprocess.run(cmd, cwd=paths.REPO_ROOT, env=env, capture_output=True, timeout=timeout,
                              creationflags=flags)
    except (OSError, subprocess.SubprocessError) as e:
        log.write(f"[oknos {' '.join(args)}] could not run: {e}\n")
        log.flush()
        return 1, ""
    text = proc.stdout.decode("utf-8", "replace")
    if out_file is not None:
        out_file.write_text(text, encoding="utf-8")
    log.write(f"[oknos {' '.join(args)}] exit={proc.returncode}{f' -> {out_file.name}' if out_file else ''}\n")
    log.flush()
    return proc.returncode, text + proc.stderr.decode("utf-8", "replace")


# ---------- before: what the run reads instead of running commands ----------

def prepare(skill: str, log) -> tuple[list[str], dict | None]:
    """Write what the skill would ask `oknos` for into coach/run/. Returns the lines for the prompt and the
    report digest (or None for a skill without one)."""
    folder = run_dir()
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*"):
        if old.is_file():
            old.unlink(missing_ok=True)
    made: list[str] = []
    digest = None
    if skill != "watch":
        target = folder / "report.json"
        code, _ = oknos(["report", "--for", skill], log, target)
        if code == 0:
            made.append(f"the learner's record, cut to what this skill reads (`oknos report --for {skill}`) -> "
                        f"{target.as_posix()}")
            try:
                digest = json.loads(target.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                digest = None
        if skill in ("coach", "tutor"):
            oknos(["report", "--words", "--only", "covered"], log, folder / "report-words.json")
            made.append(f"`oknos report --words` (the words met) -> {(folder / 'report-words.json').as_posix()}")
    if skill == "capture":
        oknos(["extract"], log, folder / "extract.txt")
        made.append(f"`oknos extract` -> {(folder / 'extract.txt').as_posix()}")
    if skill in ("daily-prep", "coach", "mark") and _speaking_waits(digest) and _speech_model_here():
        code, _ = oknos(["--group", "speech", "oknos", "transcribe"], log, timeout=1200)
        made.append("the speaking recordings were transcribed" + ("" if code == 0 else " (it failed: leave them)"))
    if skill == "daily-prep" and (_profile().get("podcast") or {}).get("personal"):
        oknos(["podcast", "material", "next"], log, folder / "podcast-material.json")
        made.append(f"`oknos podcast material next` (which personal episode is due, and its material) -> "
                    f"{(folder / 'podcast-material.json').as_posix()}")
    if skill in ("daily-prep", "podcast"):
        code, text = oknos(["podcast", "list"], log, folder / "podcast-list.txt")
        if code == 0:
            made.append(f"`oknos podcast list` -> {(folder / 'podcast-list.txt').as_posix()}")
    return made, digest


def _speaking_waits(digest: dict | None) -> bool:
    pending = ((digest or {}).get("submissions") or {}).get("pending") or []
    return any(isinstance(p, dict) and "transcript" in p and not p.get("transcript") for p in pending)


def _speech_model_here() -> bool:
    try:
        from . import transcribe
        return transcribe.model_cached()
    except Exception:  # noqa: BLE001 - the speech group may not be installed
        return False


# ---------- what a daily prep has to do today ----------

def daily_parts(digest: dict | None) -> dict:
    """The parts of a daily prep that are due, decided from the record before the agent starts: items (with how
    many), marking, the personal episode, a chapter episode. `none_due` when there is nothing at all."""
    d = digest or {}
    stock = sum(int(p.get("unseen_servable", p.get("unseen", 0)) or 0) for p in d.get("generated_stock") or []
                if isinstance(p, dict))
    away = (d.get("activity") or {}).get("days_since_last_practice")
    pace = d.get("pace") or {}
    if stock > STOCK_LINE:
        items = {"due": False, "why": f"{stock} unseen coach items already wait (more than {STOCK_LINE})"}
    elif isinstance(away, int) and away >= AWAY_DAYS:
        items = {"due": True, "max": AWAY_ITEMS, "why": f"the learner has not practised for {away} days"}
    else:
        items = {"due": True, "max": 20 if pace.get("fast") else 15, "min": 8}
    pending = (d.get("submissions") or {}).get("pending") or []
    marking = {"due": bool(pending), "count": len(pending)}
    personal = {"due": False}
    material = run_dir() / "podcast-material.json"
    if (_profile().get("podcast") or {}).get("personal") and material.is_file():
        try:
            m = json.loads(material.read_text(encoding="utf-8"))
            personal = {"due": bool(m.get("kind")) and not m.get("exists"), "kind": m.get("kind"), "id": m.get("id"),
                        "why": m.get("why")}
        except (OSError, json.JSONDecodeError):
            pass
    chapter = {"due": False}
    if _has_own_episodes():
        missing = _chapter_episode_missing(pace.get("ahead") or [], _episode_lang())
        chapter = {"due": bool(missing), "stage": missing}
    none_due = not (items["due"] or marking["due"] or personal["due"] or chapter["due"])
    return {"items": items, "marking": marking, "personal_episode": personal, "chapter_episode": chapter,
            "none_due": none_due}


def _episode_lang() -> str:
    p = _profile()
    return (p.get("podcast") or {}).get("lang") or p.get("ui_lang") or "en"


def _has_own_episodes() -> bool:
    root = paths.learner_dir() / "podcasts"
    return root.is_dir() and any(root.glob("*/script.json"))


def _chapter_episode_missing(ahead: list[str], lang: str) -> str | None:
    from . import podcast
    have = {(m.get("stage"), m.get("lang")) for m in podcast.listing() if m.get("kind") == "chapter"}
    have |= {(s.get("stage"), s.get("lang")) for s in podcast.scripts() if s.get("kind") == "chapter"}
    return next((stage for stage in ahead[:2] if (stage, lang) not in have), None)


def parts_text(parts: dict) -> str:
    """The parts, in words for the prompt: what to do today, and what to leave."""
    it, mk, pe, ce = parts["items"], parts["marking"], parts["personal_episode"], parts["chapter_episode"]
    lines = []
    if it["due"]:
        lines.append(f"- Exercises: write {it.get('min', 1)}–{it['max']} items (step 3–4)" +
                     (f" ({it['why']})" if it.get("why") else "") + ".")
    else:
        lines.append(f"- Exercises: none today ({it['why']}). Skip steps 3–4.")
    lines.append(f"- Marking: {mk['count']} submission(s) wait (step 2)." if mk["due"]
                 else "- Marking: nothing waits. Skip step 2; do not read the mark skill.")
    lines.append(f"- Personal episode: write the {pe['kind']} one, `{pe['id']}` (step 5b); the material is in the file "
                 "above. The app checks and renders it after you." if pe["due"]
                 else "- Personal episode: none to write today. Skip step 5b.")
    lines.append(f"- Chapter episode: write the one for `{ce['stage']}` (step 5a). The app checks and renders it."
                 if ce["due"] else "- Chapter episode: none missing. Skip step 5a.")
    if not pe["due"] and not ce["due"]:
        lines.append("- So do not read the podcast skill today.")
    return "TODAY'S PARTS (decided by the app from the record):\n" + "\n".join(lines)


# ---------- after: the checks, and the steps that only need the app ----------

def check(skill: str, since: float, log, *, expect_items: bool = False) -> str:
    """The checks the skill would have run itself. Returns the problems, or "". `expect_items`: exercises were due,
    so a new items file must be there (a model once said it had written them when its writes had been refused)."""
    problems = []
    if expect_items and not new_items(since):
        problems.append("No new exercises file was written in the learner folder's `generated/` packs, though "
                        "exercises were due today. Write them there now (if a write was refused, say so).")
    code, text = oknos(["validate", str(paths.learner_dir())], log)
    if code != 0:
        problems.append("`oknos validate` of the learner folder:\n" + text.strip()[-3000:])
    for pid in new_scripts(since):
        if pid.split(".")[0] in ("daily", "weekly"):  # its lessons, from the items it uses (2026-12-12)
            oknos(["podcast", "covers", pid, "--write"], log)
        code, text = oknos(["podcast", "check", pid], log)
        if code != 0:
            problems.append(f"`oknos podcast check {pid}`:\n" + text.strip()[-3000:])
    return "\n\n".join(problems)


def new_items(since: float) -> list[str]:
    root = paths.learner_dir() / "generated"
    if not root.is_dir():
        return []
    return sorted(str(p) for p in root.glob("*/items/*.json") if p.stat().st_mtime >= since)


def new_scripts(since: float) -> list[str]:
    root = paths.learner_dir() / "podcasts"
    if not root.is_dir():
        return []
    return sorted(p.parent.name for p in root.glob("*/script.json") if p.stat().st_mtime >= since)


def fits(cost: dict) -> tuple[bool, str]:
    """Whether a render stays inside the free tiers and today's Gemini requests (the podcast skill's rule)."""
    for name, row in (cost.get("by_provider") or {}).items():
        free = row.get("free")
        if free and row.get("used_this_month", 0) + row.get("chars", 0) > FREE_SHARE * free:
            return False, f"{name}: over {int(FREE_SHARE * 100)}% of its free characters this month"
        if row.get("daily_requests") and row.get("requests_today", 0) + row.get("requests", 0) > row["daily_requests"]:
            return False, f"{name}: not enough requests left today"
    return True, ""


def after(skill: str, since: float, log, *, audio: bool = True) -> list[str]:
    """Reload, then the audio steps: the voice of the new items, the new episodes, the pruning. Returns notes on
    what was done or left, for the run's record. `audio=False` (OKNOS_RUN_NO_AUDIO) leaves the audio out."""
    notes: list[str] = []
    oknos(["reload"], log)
    if os.environ.get("OKNOS_RUN_NO_AUDIO"):
        audio = False
    if not audio:
        return notes
    if skill in ("daily-prep", "coach", "capture", "tutor", "mark"):
        code, _ = oknos(["voice", "build"], log, timeout=1800)
        notes.append("voice built" if code == 0 else "voice build failed")
    if skill in ("daily-prep", "podcast"):
        from . import podcast
        rendered_personal = False
        for pid in new_scripts(since):
            try:
                c = podcast.check(pid)
            except Exception as e:  # noqa: BLE001 - a broken script is the check's problem, already reported
                notes.append(f"{pid}: not rendered ({e.__class__.__name__})")
                continue
            if c["problems"]:
                notes.append(f"{pid}: not rendered (the script still has problems)")
                continue
            ok, why = fits(c["cost"])
            if not ok:
                notes.append(f"{pid}: script ready, audio left for later ({why})")
                continue
            code, text = oknos(["podcast", "render", pid, "--wait"], log, timeout=3600)
            notes.append(f"{pid}: rendered" if code == 0 else f"{pid}: render failed")
            rendered_personal |= pid.split(".")[0] in ("daily", "weekly")
        if rendered_personal:
            oknos(["podcast", "prune"], log)
        oknos(["reload"], log)
    return notes


def app_prompt(skill: str, made: list[str], agent: str) -> str:
    """How the run works when the app does the commands (every agent: Claude Code too since 2026-12-06)."""
    repo = paths.REPO_ROOT.as_posix()
    ready = "\n".join(f"- {m}" for m in made) or "- (nothing needed)"
    return (f"\n\nHOW THIS RUN WORKS. The repository is {repo}; every path in the skill is relative to it (this "
            f"skill: {repo}/.agents/skills/{skill}/SKILL.md). You may not run any command in this run (no shell, no "
            "`uv run …`, no `python …`): the app has done the `oknos` steps for you, and does the rest after you. "
            f"Read these files instead:\n{ready}\n"
            "Where the skill says to run `oknos report`, read the report file above, once. Where it says to run "
            "`oknos validate`, `reload`, `voice build`, `podcast check`, `podcast render`, `podcast prune` or "
            "`transcribe`, skip it: the app validates when you finish and sends you any problems once, then reloads, "
            "builds the voice and renders a new episode within the free quotas. Write with your file tools only, "
            "only in the learner folder and content/private/. Read only the parts of long files you need. "
            "Never read learner/secrets.env.")
