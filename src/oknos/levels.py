"""The book's level tests: the road on the Exam screen (docs/design/EXAM-AND-LEVEL-TESTS.md).

A level test is a mock whose blueprint is of kind "level" (`exams/level-a1.json` …): a shorter
test in the real exam's format that closes a stage of the curriculum. A course has its own road:
the Oknos book shows A1, A2 and B1, Oknos B1 the B1 test (closing b1-13, not the book's bridge) and
Oknos B2 the B2 test (`on_road`, `stage_of`). Its forms are mocks like
any other (the open pack `content/open/level-tests/` carries them in `mocks/`, the coach may
write more); this module only reads their runs and says, per level:

- which forms there are, which are taken, and the next one to take;
- the latest result of each part, across forms (a retake is the same part of another form);
- where each part stands against its line, with a band of one binomial standard error at the
  line: `secure`, `close_above`, `close_below`, `below`. A part of 15 questions near a 60% line
  has a standard error of about two questions, so a result inside that band says "take the part
  of another form to be sure", not passed or failed (§3.6 of the design);
- whether the level is passed (every part at or above its line), and whether the result was an
  early try (taken before the level's last lesson was reached). Failing never holds anything
  back; passing early only lets the screen offer to count the level's lessons done.
"""

from __future__ import annotations

import math
import sqlite3

from oknos import db, exams, mock
from oknos.packs import Catalog


def band(unit: exams.UnitSpec, line_share: float) -> float | None:
    """One binomial standard error at the line, in points: out_of × √(p(1−p)/n), n the part's
    questions. None for a part the coach marks (one piece of writing is not n questions)."""
    if unit.marked_by != "app":
        return None
    n = sum(t.questions or 0 for t in unit.tasks)
    if n <= 0:
        return None
    return round(unit.points * math.sqrt(line_share * (1 - line_share) / n), 2)


def part_state(points: float | None, line: float, se: float | None, status: str | None) -> str:
    if points is None:
        return "waiting" if status == "waiting_for_coach" else "not_taken"
    if se is None:
        return "secure" if points >= line else "below"
    if points >= line + se:
        return "secure"
    if points >= line:
        return "close_above"
    if points >= line - se:
        return "close_below"
    return "below"


def course_of(prog) -> str | None:
    cur = getattr(prog, "curriculum", None) if prog is not None else None
    return getattr(cur, "id", None)


def stage_of(bp: exams.Blueprint, prog) -> str | None:
    """The stage this level test closes in the learner's course: the B1 test closes the book's bridge
    and the Oknos B1 course's last chapter (the blueprint's after_stages)."""
    return bp.stage_in(course_of(prog))


def on_road(bp: exams.Blueprint, prog) -> bool:
    """Is this level test on the road of the learner's course: it closes one of the course's stages,
    or its level is one the course teaches (the book's A1 to B1; Oknos B1's B1; Oknos B2's B2). With
    no course, every level test of an exam the learner tracks (B2 only for a learner aiming at it)."""
    if prog is None:
        return bp.exam is None or bp.exam in exams.tracked()
    stage = stage_of(bp, prog)
    return any(s["id"] == stage for s in prog.stages) or bp.level in {s.get("level") for s in prog.stages}


def reached(bp: exams.Blueprint, prog) -> bool:
    """Has the learner come to the end of this level: its last stage done, or its chapter read?"""
    stage = stage_of(bp, prog)
    if prog is None or not stage:
        return False
    st = next((s for s in prog.stages if s["id"] == stage), None)
    if st is None:
        return False
    return st["order"] < prog.current or bool(st["chapter"] and st["chapter"]["read"])


def _runs(conn: sqlite3.Connection, blueprint: str) -> list[sqlite3.Row]:
    return conn.execute("SELECT * FROM mock_runs WHERE blueprint=? ORDER BY id", (blueprint,)).fetchall()


def view(conn: sqlite3.Connection, catalog: Catalog, prog=None, defs: list[dict] | None = None) -> list[dict]:
    """The level tests of the learner's course (on_road), in level order, as the road shows it."""
    defs = defs if defs is not None else mock.definitions(catalog)
    stage_titles = {s["id"]: s["title"] for s in prog.stages} if prog else {}
    out = []
    for bp in exams.level_blueprints().values():
        if not on_road(bp, prog):
            continue
        stage = stage_of(bp, prog)
        runs = _runs(conn, bp.id)
        taken = {r["mock_id"] for r in runs if r["status"] != "running" or r["finished_at"]}
        running = next((r for r in reversed(runs) if r["status"] == "running" and not r["finished_at"]), None)
        forms = []
        for d in defs:
            if d["blueprint"] != bp.id:
                continue
            state = "taken" if d["id"] in taken else "running" if running and running["mock_id"] == d["id"] else "new"
            forms.append({"id": d["id"], "title": d["title"], "ok": d["ok"], "state": state,
                          "official": d.get("official", False),
                          "run_id": running["id"] if state == "running" else None})
        latest = mock.latest_unit_results(conn, bp.id) if runs else {}
        share = bp.pass_rule.unit_min_share
        parts = []
        for u in bp.units:
            res = latest.get(u.id) or {}
            line = bp.pass_line(u)
            se = band(u, share)
            pts = res.get("points")
            parts.append({"unit": u.id, "skill": u.skill, "title": u.title.model_dump(), "minutes": u.minutes,
                          "out_of": u.points, "line": line, "se": se, "points": pts, "date": res.get("date"),
                          "marked_by": u.marked_by, "unanswered": res.get("unanswered", 0),
                          "state": part_state(pts, line, se, res.get("status"))})
        scored = [p for p in parts if p["points"] is not None]
        passed = None
        if scored and len(scored) == len(parts):
            passed = all(p["points"] >= p["line"] - 1e-9 for p in parts)
        elif any(p["points"] is not None and p["points"] < p["line"] - 1e-9 for p in parts):
            passed = False
        is_reached = reached(bp, prog)
        started = runs[0]["started_at"][:10] if runs else None
        out.append({
            "id": bp.id, "level": bp.level, "short": bp.short, "title": bp.title.model_dump(),
            "note": bp.note.model_dump() if bp.note else None, "exam": bp.exam,
            "after_stage": stage, "after_title": stage_titles.get(stage),
            "reached": is_reached, "minutes": sum(u.minutes for u in bp.units),
            "pass_rule": bp.pass_rule.model_dump(), "forms": forms,
            "next_form": next((f["id"] for f in forms if f["state"] == "new" and f["ok"]), None),
            "running_run": running["id"] if running else None,
            "parts": parts, "taken_parts": len(scored), "passed": passed,
            "weak": [p["unit"] for p in parts if p["state"] in ("close_below", "below", "close_above")],
            "first_taken": started, "early": bool(runs) and not is_reached,
            # passed before its last lesson: the road may offer to count the level's lessons done
            "offer_done": passed is True and not is_reached and prog is not None,
        })
    return out


def count_done(conn: sqlite3.Connection, catalog, prog, level_id: str) -> list[str]:
    """Count the lessons a passed level test covers as done (stage_checks, as a passed "test me"
    check does): only on the learner's tap, only when the test is passed. Their items stay: new
    words come into sessions as before, and the book moves on to the next level."""
    bp = exams.find(level_id)
    if bp is None or bp.kind != "level" or prog is None:
        raise ValueError("not a level test")
    lv = next((x for x in view(conn, catalog, prog) if x["id"] == level_id), None)
    if not lv or lv["passed"] is not True:
        raise ValueError("the level test is not passed")
    ids = [s["id"] for s in prog.stages]
    stage = stage_of(bp, prog)
    if stage not in ids:
        raise ValueError("the level's last stage is not in this curriculum")
    upto = ids.index(stage)
    cur = prog.curriculum.id
    done = {r[0] for r in conn.execute("SELECT stage FROM stage_checks WHERE curriculum=? AND passed=1", (cur,))}
    score = sum(p["points"] for p in lv["parts"]) / sum(p["out_of"] for p in lv["parts"])
    added = []
    with conn:
        for sid in ids[:upto + 1]:
            if sid not in done:
                conn.execute("INSERT INTO stage_checks(curriculum, stage, session_id, started_at, finished_at, score, passed) "
                             "VALUES (?, ?, NULL, ?, ?, ?, 1)", (cur, sid, db.now(), db.now(), round(score, 3)))
                added.append(sid)
    return added
