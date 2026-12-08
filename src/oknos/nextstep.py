"""The one next step the Exam screen offers first (docs/design/EXAM-AND-LEVEL-TESTS.md §7.2).

A fixed list of rules, checked in order; the first that applies is the step. Deterministic, so it
can be tested and explained, and the same on the Exam screen, the home's exam tile and in the
report. No agent chooses it. Each step says what (a kind and its numbers, worded by the front
end in the learner's language), why (its rule), what to press (an action), and which row of the
screen it changes.

1. a mock or level-test part is open (its clock runs)        → continue it
2. writing or speaking from a test or mock waits for marks   → have them marked (a Coach run)
3. the exam is ≤ 8 weeks away, no full mock in 3 weeks       → a mock (official if unseen and ≤ 6 weeks)
4. a level is finished (its last lesson) and its test untaken → the level test (the active course's)
5. a level-test part is below or close to its line           → practise that skill; a week on, the part of another form
6. the learner is below the exam's level                     → the next chapter (the test of their level early, as the second)
7. an exam unit has no number                                → the unseen exam tasks of that unit that would give it one
8. an exam unit is below or unclear                          → practise the unit with the most points to gain
9. otherwise                                                 → the next chapter, or today's session

Also here: the practice of rules 7 and 8, the only practice that counts as evidence: a unit's
exam-format items at the exam's level, those never answered first.
"""

from __future__ import annotations

import json
import random
import sqlite3
from datetime import date, timedelta

from oknos import db, exams, session
from oknos.packs import OPEN_TASKS, Catalog, servable

LEVEL_RANK = {"A1": 0, "A2": 1, "B1": 2, "B2": 3}
EXAM_WEEKS = 8           # rule 3: an exam this close wants a mock
OFFICIAL_WEEKS = 6       # keep the official papers for the last six weeks
MOCK_GAP_DAYS = 21       # a full mock in the last three weeks is enough
KEEP_OFFICIAL = 2        # official papers kept unseen for the last OFFICIAL_WEEKS
RETAKE_DAYS = 7          # rule 5: practise first, then the same part of another form a week on
PRACTICE_MINUTES = 12
HISTORY_FIRST = ("history",)  # the most learnable points when two units tie (SPEC §1.3)


def target(profile: dict) -> str:
    """The exam the learner aims at: the profile's, else A2 + history (the lower route)."""
    bps = exams.load_blueprints()
    t = profile.get("target_exam")
    return t if t in bps else "a2ltr" if "a2ltr" in bps else next(iter(bps), "a2ltr")


def position(prog) -> dict | None:
    """Where the learner is in the book: the furthest of the current stage and the last chapter read."""
    if prog is None:
        return None
    idx = prog.current
    for st in prog.stages:
        if st["chapter"] and st["chapter"]["read"]:
            idx = max(idx, min(st["order"] + 1, len(prog.stages) - 1))
    return prog.stages[idx]


# ---------- the practice that counts: a unit's unseen exam tasks at the exam's level ----------

def unit_pool(conn: sqlite3.Connection, catalog: Catalog, ui_lang: str, exam: str, unit: str) -> list[str]:
    """Item keys that would be evidence for this exam unit, never answered first, then the rest of
    the unit's items answered wrong, in that order. Flagged items and mocks' items are left out."""
    bp = exams.load_blueprints().get(exam)
    u = bp.unit(unit) if bp else None
    if u is None:
        return []
    tasks = {t.id for t in u.tasks}
    need = LEVEL_RANK[bp.level]
    held = session.flagged_keys(conn) | session.reserved_for_mocks(conn)
    tried = {r[0] for r in conn.execute("SELECT DISTINCT item_key FROM attempts")}
    subs = {r[0] for r in conn.execute("SELECT DISTINCT item_key FROM submissions")}
    fresh, again = [], []
    for k, _, item in servable(catalog, ui_lang):
        if item.exam_task not in tasks or LEVEL_RANK.get(item.level, 0) < need or k in held:
            continue
        if k in tried or k in subs:
            if not isinstance(item, OPEN_TASKS):
                again.append(k)
        else:
            fresh.append(k)
    return fresh + again


def unseen_count(conn, catalog, ui_lang, exam, unit) -> int:
    tried = {r[0] for r in conn.execute("SELECT DISTINCT item_key FROM attempts")}
    return sum(1 for k in unit_pool(conn, catalog, ui_lang, exam, unit) if k not in tried)


def practice(conn: sqlite3.Connection, catalog: Catalog, ui_lang: str, exam: str, unit: str,
             minutes: int = PRACTICE_MINUTES, rng: random.Random | None = None) -> dict:
    """A practice session of one exam unit's tasks (rules 7 and 8), sized to `minutes`."""
    rng = rng or random.Random()
    secs = session.seconds_per_card(conn, catalog)
    budget = max(1, minutes) * 60
    cards = []
    for k in unit_pool(conn, catalog, ui_lang, exam, unit):
        item = catalog.items[k][1]
        cost = secs.get(session.card_class(item), 90)
        if cards and budget - cost < 0:
            break
        budget -= cost
        cards.append({**session.task_card(k, item, rng), "segment": "task"})
    with conn:
        cur = conn.execute(
            "INSERT INTO sessions(started_at, kind, planned_minutes, items_planned, plan_json) VALUES (?, 'practice', ?, ?, ?)",
            (db.now(), minutes, len(cards), json.dumps(cards, ensure_ascii=False)))
    return {"session_id": cur.lastrowid, "kind": "practice", "minutes": minutes, "cards": cards, "resumed": False,
            "total": len(cards), "done": 0, "exam": exam, "unit": unit}


# ---------- the rules ----------

def _step(rule: int, kind: str, exam: str, action: dict, changes: dict | None = None,
          secondary: dict | None = None, **params) -> dict:
    return {"rule": rule, "kind": kind, "exam": exam, "params": params, "action": action,
            "changes": changes, "secondary": secondary}


def _read_or_daily(prog, nxt: dict | None) -> dict:
    if nxt and nxt.get("kind") == "read":
        return {"type": "read", "stage": nxt["stage"]}
    return {"type": "daily"}


def decide(conn: sqlite3.Connection, catalog: Catalog, profile: dict, *, prog, ready: dict, levels: list[dict],
           defs: list[dict], runs: list[dict], candidates: list[dict], next_action: dict | None,
           ui_lang: str = "en", today: date | None = None) -> dict:
    today = today or db.today()
    exam = target(profile)
    bp = exams.load_blueprints().get(exam)
    exam_level = bp.level if bp else "A2"
    pos = position(prog)

    # 1. a part whose clock is running
    for r in runs:
        for s in r["sections"]:
            if s["state"] == "open":
                lvl = exams.find(r["blueprint"])
                return _step(1, "continue", exam, {"type": "mock_run", "run_id": r["run_id"]},
                             level=lvl.short if lvl and lvl.kind == "level" else None,
                             unit=s["unit"], blueprint=r["blueprint"])

    # 2. writing or speaking waiting for the coach's marks
    waiting = sum(1 for r in runs for s in r["sections"]
                  if (s.get("result") or {}).get("status") == "waiting_for_coach")
    if waiting:
        return _step(2, "mark", exam, {"type": "coach", "action": "mark"}, n=waiting)

    # 3. an announced exam close by
    soon = next((c for c in candidates if c.get("exam") == exam and c.get("weeks_left") is not None
                 and 0 <= c["weeks_left"] <= EXAM_WEEKS), None)
    if soon:
        since = (today - timedelta(days=MOCK_GAP_DAYS)).isoformat()
        recent = any(r["blueprint"] == exam and r["status"] == "finished" and (r["finished_at"] or "") >= since
                     for r in runs)
        if not recent:
            taken = {r["mock_id"] for r in runs if r["status"] != "running"}
            fresh = [d for d in defs if d["blueprint"] == exam and d["ok"] and d["id"] not in taken]
            official = [d for d in fresh if d.get("official")]
            own = [d for d in fresh if not d.get("official")]
            # the official papers are the closest thing to the exam, and each is a first sight once: keep
            # KEEP_OFFICIAL of them unseen for the last weeks; before that, the coach's own mocks first
            if soon["weeks_left"] <= OFFICIAL_WEEKS:
                pick = official or own
            else:
                pick = own or official[:max(0, len(official) - KEEP_OFFICIAL)]
            if pick:
                return _step(3, "mock", exam, {"type": "mock_start", "mock_id": pick[0]["id"]},
                             weeks=round(soon["weeks_left"]), date=soon["date"], official=bool(pick[0].get("official")))
            return _step(3, "mock_ask", exam, {"type": "coach", "action": "mock"},
                         weeks=round(soon["weeks_left"]), date=soon["date"])

    # the levels up to the exam's, and a course's own level even above it: a learner in Oknos B1 or B2
    # gets that course's test at its end whatever exam they aim at (the road holds the course's tests only)
    floor = min((LEVEL_RANK.get(s.get("level"), 0) for s in prog.stages), default=0) if prog else 0
    relevant = [lv for lv in levels if LEVEL_RANK[lv["level"]] <= max(LEVEL_RANK[exam_level], floor)]

    # 4. a finished level whose test is not taken
    for lv in relevant:
        if lv["reached"] and lv["taken_parts"] == 0:
            if lv["running_run"]:
                return _step(4, "level_test", exam, {"type": "mock_run", "run_id": lv["running_run"]},
                             {"kind": "level", "id": lv["id"]}, level=lv["short"], minutes=lv["minutes"], started=True)
            if lv["next_form"]:
                return _step(4, "level_test", exam, {"type": "mock_start", "mock_id": lv["next_form"]},
                             {"kind": "level", "id": lv["id"]}, level=lv["short"], minutes=lv["minutes"], started=False)
            return _step(4, "level_form_ask", exam, {"type": "coach", "action": "level-test"},
                         {"kind": "level", "id": lv["id"]}, level=lv["short"])

    # 5. a level-test part below or close to its line
    for lv in relevant:
        for p in lv["parts"]:
            if p["state"] not in ("below", "close_below"):
                continue
            days = (today - date.fromisoformat(p["date"])).days if p["date"] else 0
            if days >= RETAKE_DAYS and lv["next_form"]:
                return _step(5, "level_retake", exam, {"type": "mock_start", "mock_id": lv["next_form"], "unit": p["unit"]},
                             {"kind": "level", "id": lv["id"]}, level=lv["short"], unit=p["unit"],
                             points=p["points"], out_of=p["out_of"], line=p["line"])
            if days >= RETAKE_DAYS and not lv["running_run"]:  # every form taken: the agent writes another
                return _step(5, "level_form_ask", exam, {"type": "coach", "action": "level-test"},
                             {"kind": "level", "id": lv["id"]}, level=lv["short"], unit=p["unit"])
            what = p["skill"] if p["skill"] in ("reading", "listening", "writing", "speaking") else "tasks"
            return _step(5, "level_practise", exam, {"type": "choose", "what": what, "minutes": PRACTICE_MINUTES},
                         {"kind": "level", "id": lv["id"]}, level=lv["short"], unit=p["unit"],
                         points=p["points"], out_of=p["out_of"], line=p["line"], retake_in=max(0, RETAKE_DAYS - days))

    # 6. below the exam's level: the book is the preparation
    if pos and LEVEL_RANK.get(pos["level"], 0) < LEVEL_RANK[exam_level]:
        here = next((lv for lv in levels if lv["level"] == pos["level"]), None)
        second = ({"type": "mock_start", "mock_id": here["next_form"], "level": here["short"]}
                  if here and here["next_form"] and not here["reached"] else None)
        lessons_to_go = sum(1 for s in prog.stages if s["order"] >= pos["order"]
                            and LEVEL_RANK.get(s["level"], 0) < LEVEL_RANK[exam_level])
        return _step(6, "book", exam, _read_or_daily(prog, next_action), None, second,
                     stage=pos["id"], title=pos["title"], level=pos["level"], exam_level=exam_level,
                     lessons_to_go=lessons_to_go)

    units = (ready.get(exam) or {}).get("units", [])

    # 7. a unit with no number
    for u in units:
        if u["state"] != "no_evidence":
            continue
        left = unseen_count(conn, catalog, ui_lang, exam, u["unit"])
        need = max(1, u["evidence_needed"] - u["evidence"])
        changes = {"kind": "unit", "id": u["unit"]}
        if left:
            return _step(7, "evidence", exam, {"type": "exam_practice", "exam": exam, "unit": u["unit"]},
                         changes, unit=u["unit"], need=need, have=u["evidence"], available=left,
                         marked_by=u["marked_by"])
        return _step(7, "evidence_ask", exam, {"type": "coach", "action": "prep"}, changes,
                     unit=u["unit"], need=need, marked_by=u["marked_by"])

    # 8. the unit with the most points to gain
    gaps = []
    for u in units:
        if u["state"] not in ("below", "unclear"):
            continue
        gap = max(0.0, u["pass_line"] - (u["estimate"] if u["state"] == "below" else u["low"]))
        gaps.append((-gap, 0 if u["unit"] in HISTORY_FIRST else 1, u))
    if gaps:
        gaps.sort(key=lambda g: (g[0], g[1]))
        u = gaps[0][2]
        return _step(8, "gap", exam, {"type": "exam_practice", "exam": exam, "unit": u["unit"]},
                     {"kind": "unit", "id": u["unit"]}, unit=u["unit"], state=u["state"],
                     estimate=u["estimate"], low=u["low"], line=u["pass_line"], points=u["points"])

    # 9. keep going
    return _step(9, "keep_going", exam, _read_or_daily(prog, next_action),
                 stage=pos["id"] if pos else None, title=pos["title"] if pos else None)
