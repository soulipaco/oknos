"""The Progress screen (`?progress`, `GET /api/progress`): the learner's record as a dashboard.

Everything here is read from the database the app already keeps; nothing new is stored.

- days: one entry per day for the last HEATMAP_WEEKS weeks (answers, minutes, right, a chapter
  opened or finished), for the calendar; a study day is a day with an answer or a chapter read.
- streak: days in a row up to today (or up to yesterday while today is still open), and the best.
- weeks: the last WEEKS weeks (Monday to Sunday): minutes, answers, accuracy, days, new words.
- words: what each word card is now (new, learning, secure, known) and, week by week, how many
  words have been met and how many answered right at least once (the history the database keeps;
  a card's past interval is not stored, so "known" has no history).
- course: every stage of the curriculum with its ring (the same numbers as the Book).
- due: the reviews that fall due in the coming DUE_DAYS days (overdue ones count on today).
- areas: accuracy per area in the last 30 days, against the 30 days before.
- readiness: per exam and unit, now and at the end of each of the last TREND_WEEKS weeks.
- weak: the words and verb forms missed most often in the last WEAK_DAYS days.

Minutes are answering time, each answer capped (two minutes, ten for writing and speaking), as in
a session's summary: reading a chapter adds days, not minutes.
"""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from oknos import db, exams, plan, readiness, scheduler
from oknos.checking import meaning
from oknos.packs import Catalog, FormItem, VocabItem, servable
from oknos.session import EVIDENCE_MIN, PERSON_EL, _area, gate, status_of

HEATMAP_WEEKS = 26
WEEKS = 12
DUE_DAYS = 14
TREND_WEEKS = 8
WEAK_DAYS = 60
WEAK_MAX = 8
LEARNED = ("secure", "known")

MINUTES_SQL = ("SUM(CASE WHEN correct IS NULL THEN MIN(COALESCE(latency_ms, 20000), 600000) "
               "ELSE MIN(COALESCE(latency_ms, 20000), 120000) END)")


def _monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _per_day(conn: sqlite3.Connection, since: date) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for r in conn.execute(
        f"SELECT substr(ts, 1, 10) AS d, COUNT(*) AS n, {MINUTES_SQL} AS ms, "
        "SUM(CASE WHEN correct IS NOT NULL THEN 1 ELSE 0 END) AS checked, SUM(COALESCE(correct, 0)) AS right "
        "FROM attempts WHERE substr(ts, 1, 10) >= ? GROUP BY d", (since.isoformat(),)
    ):
        out[r["d"]] = {"answers": r["n"], "minutes": round((r["ms"] or 0) / 60000, 1),
                       "checked": r["checked"] or 0, "right": r["right"] or 0}
    return out


def _reading_days(conn: sqlite3.Connection) -> set[str]:
    days: set[str] = set()
    try:
        for r in conn.execute("SELECT opened_at, finished_at FROM chapter_reads"):
            days.update(ts[:10] for ts in (r["opened_at"], r["finished_at"]) if ts)
    except sqlite3.OperationalError:
        pass
    return days


def streaks(study_days: set[str], today: date) -> dict:
    """Days in a row ending today, or yesterday while today has nothing yet (the streak is still
    alive until the day is over), and the longest run ever."""
    start = today if today.isoformat() in study_days else today - timedelta(days=1)
    current = 0
    d = start
    while d.isoformat() in study_days:
        current += 1
        d -= timedelta(days=1)
    best = run = 0
    prev: date | None = None
    for s in sorted(study_days):
        d = date.fromisoformat(s)
        run = run + 1 if prev is not None and (d - prev).days == 1 else 1
        best = max(best, run)
        prev = d
    return {"current": current, "best": max(best, current), "today": today.isoformat() in study_days}


def strip(conn: sqlite3.Connection, catalog: Catalog, ui_lang: str) -> dict:
    """The home screen's small progress strip: the streak, words learned, this week's minutes."""
    today = db.today()
    monday = _monday(today)
    per = _per_day(conn, monday - timedelta(days=7))
    studied = {d for d, v in per.items() if v["answers"]} | _reading_days(conn)
    all_days = {r[0] for r in conn.execute("SELECT DISTINCT substr(ts, 1, 10) FROM attempts")} | studied
    vocab = {k for k, _, i in servable(catalog, ui_lang) if isinstance(i, VocabItem)}
    # learned: secure or known (an interval of 6+ days), the same count as the Words and Progress screens
    learned = sum(1 for k, st in scheduler.all_states(conn).items() if k in vocab and status_of(st) in LEARNED)
    week = sum(v["minutes"] for d, v in per.items() if d >= monday.isoformat())
    last = sum(v["minutes"] for d, v in per.items() if d < monday.isoformat())
    return {"streak": streaks(all_days, today), "words_learned": learned, "words_total": len(vocab),
            "week_minutes": round(week), "last_week_minutes": round(last),
            "week_days": [{"date": (monday + timedelta(days=i)).isoformat(),
                           "studied": (monday + timedelta(days=i)).isoformat() in all_days} for i in range(7)]}


def _item_label(item, ui_lang: str) -> dict | None:
    if isinstance(item, VocabItem):
        return {"kind": "word", "el": item.el, "meaning": meaning(item, ui_lang)}
    if isinstance(item, FormItem):
        cue = item.cue
        return {"kind": "form", "el": " / ".join(f[0] for f in item.answer.values()),
                "meaning": ", ".join(x for x in (cue.lemma, PERSON_EL.get(cue.person or "")) if x) if cue else ""}
    return None


def view(conn: sqlite3.Connection, catalog: Catalog, ui_lang: str, profile: dict) -> dict[str, Any]:
    today = db.today()
    iso = today.isoformat()
    items = {k: i for k, _, i in servable(catalog, ui_lang)}
    states = scheduler.all_states(conn)

    # --- days, the streak, weeks ---
    start = _monday(today) - timedelta(weeks=HEATMAP_WEEKS - 1)
    per = _per_day(conn, start)
    reading = _reading_days(conn)
    days = []
    d = start
    while d <= today:
        k = d.isoformat()
        v = per.get(k, {"answers": 0, "minutes": 0, "checked": 0, "right": 0})
        days.append({"date": k, **v, "read": k in reading})
        d += timedelta(days=1)
    every_day = {r[0] for r in conn.execute("SELECT DISTINCT substr(ts, 1, 10) FROM attempts")} | reading
    total = conn.execute(f"SELECT COUNT(*) AS n, {MINUTES_SQL} AS ms, SUM(CASE WHEN correct IS NOT NULL THEN 1 ELSE 0 END) AS checked, "
                         "SUM(COALESCE(correct, 0)) AS right, MIN(ts) AS first FROM attempts").fetchone()

    # new words per week: the first attempt at each word card
    first_word: dict[str, str] = {}
    first_right: dict[str, str] = {}
    for r in conn.execute("SELECT item_key, MIN(substr(ts, 1, 10)) AS d, "
                          "MIN(CASE WHEN correct=1 THEN substr(ts, 1, 10) END) AS r FROM attempts GROUP BY item_key"):
        if isinstance(items.get(r["item_key"]), VocabItem):
            first_word[r["item_key"]] = r["d"]
            if r["r"]:
                first_right[r["item_key"]] = r["r"]
    weeks = []
    for w in range(WEEKS - 1, -1, -1):
        mon = _monday(today) - timedelta(weeks=w)
        sun = mon + timedelta(days=6)
        a, b = mon.isoformat(), sun.isoformat()
        in_week = [v for k, v in per.items() if a <= k <= b] if mon >= start else []
        if mon < start:  # older than the calendar: ask the database
            r = conn.execute(f"SELECT COUNT(*) AS n, {MINUTES_SQL} AS ms, SUM(CASE WHEN correct IS NOT NULL THEN 1 ELSE 0 END) AS checked, "
                             "SUM(COALESCE(correct, 0)) AS right, COUNT(DISTINCT substr(ts, 1, 10)) AS days "
                             "FROM attempts WHERE substr(ts, 1, 10) BETWEEN ? AND ?", (a, b)).fetchone()
            answers, minutes, checked, right, ndays = r["n"], (r["ms"] or 0) / 60000, r["checked"] or 0, r["right"] or 0, r["days"]
        else:
            answers = sum(v["answers"] for v in in_week)
            minutes = sum(v["minutes"] for v in in_week)
            checked = sum(v["checked"] for v in in_week)
            right = sum(v["right"] for v in in_week)
            ndays = sum(1 for k in every_day if a <= k <= b)
        weeks.append({"start": a, "answers": answers, "minutes": round(minutes), "days": ndays,
                      "accuracy": round(right / checked, 3) if checked else None, "checked": checked,
                      "new_words": sum(1 for x in first_word.values() if a <= x <= b),
                      "words_met": sum(1 for x in first_word.values() if x <= b),
                      "words_right": sum(1 for x in first_right.values() if x <= b)})

    # --- words and verb forms now ---
    def counts(cls) -> dict:
        out = {"new": 0, "learning": 0, "secure": 0, "known": 0}
        for k, i in items.items():
            if isinstance(i, cls):
                out[status_of(states.get(k))] += 1
        out["total"] = sum(out.values())
        # learned = secure + known, as on the Words screen and the home strip (one number everywhere, 2026-12-12);
        # seen = answered at least once
        out["learned"] = out["secure"] + out["known"]
        out["seen"] = sum(1 for k, i in items.items() if isinstance(i, cls) and k in states and states[k].reps >= 1)
        return out

    # --- the course ---
    course = None
    try:
        from oknos import curriculum
        cur = curriculum.summary(conn, catalog)
        if cur:
            course = {"id": cur["curriculum"], "title": cur["title"], "current": cur["current"]["id"],
                      "stages_done": cur["stages_done"], "stages_total": cur["stages_total"],
                      "chapters_read": sum(1 for s in cur["stages"] if s["chapter"] and s["chapter"]["read"]),
                      "chapters_total": sum(1 for s in cur["stages"] if s["chapter"]),
                      "stages": [{k: s[k] for k in ("id", "order", "title", "level", "state", "core", "learned",
                                                    "share", "mastered")}
                                 | {"chapter_read": bool(s["chapter"] and s["chapter"]["read"])} for s in cur["stages"]]}
    except Exception:  # the screen still opens if the curriculum breaks
        course = None

    # --- reviews coming ---
    due = [{"date": (today + timedelta(days=i)).isoformat(), "words": 0, "other": 0} for i in range(DUE_DAYS)]
    for k, st in states.items():
        if k not in items:
            continue
        i = max(0, (date.fromisoformat(st.due_at) - today).days)
        if i < DUE_DAYS:
            due[i]["words" if isinstance(items[k], VocabItem) else "other"] += 1
    overdue = sum(1 for k, st in states.items() if k in items and st.due_at < iso)

    # --- accuracy by area: the last 30 days against the 30 before ---
    cut, cut2 = (today - timedelta(days=30)).isoformat(), (today - timedelta(days=60)).isoformat()
    now_a: dict[str, list[int]] = defaultdict(list)
    before_a: dict[str, list[int]] = defaultdict(list)
    for r in conn.execute("SELECT item_key, ts, correct FROM attempts WHERE ts >= ? AND correct IS NOT NULL", (cut2,)):
        entry = catalog.items.get(r["item_key"])
        if entry:
            (now_a if r["ts"] >= cut else before_a)[_area(entry[1])].append(r["correct"])
    areas = []
    for a in sorted(set(now_a) | set(before_a)):
        v, p = now_a.get(a, []), before_a.get(a, [])
        areas.append({"area": a, "n": len(v), "accuracy": round(sum(v) / len(v), 3) if v else None,
                      "enough": len(v) >= EVIDENCE_MIN,
                      "before": round(sum(p) / len(p), 3) if len(p) >= EVIDENCE_MIN else None, "n_before": len(p)})
    areas.sort(key=lambda x: (not x["enough"], x["accuracy"] if x["accuracy"] is not None else 2))

    # --- readiness now, and at the end of each of the last weeks ---
    ready: dict[str, dict] = {}
    try:
        firsts = readiness.first_attempts(conn)
        ends = [min(today, _monday(today) - timedelta(weeks=w) + timedelta(days=6)) for w in range(TREND_WEEKS - 1, -1, -1)]
        for bp in exams.tracked().values():
            now = readiness.for_blueprint(conn, catalog, bp, firsts)
            past = [readiness.for_blueprint(conn, catalog, bp, firsts, as_of=e) for e in ends[:-1]] + [now]
            ready[bp.id] = {
                "exam": bp.id, "short": bp.short, "verdict": now["verdict"]["state"],
                "units": [{**{k: u[k] for k in ("unit", "points", "pass_line", "state", "estimate", "low", "high",
                                                 "evidence", "evidence_needed")},
                           "trend": [{"date": e.isoformat(), "state": p["units"][i]["state"],
                                      "estimate": p["units"][i]["estimate"]} for e, p in zip(ends, past)]}
                          for i, u in enumerate(now["units"])]}
    except Exception:  # the screen still opens if readiness breaks
        ready = {}

    # --- the words and forms missed most ---
    since = (today - timedelta(days=WEAK_DAYS)).isoformat()
    tally: dict[str, list[int]] = defaultdict(list)
    for r in conn.execute("SELECT item_key, correct FROM attempts WHERE ts >= ? AND correct IS NOT NULL ORDER BY id", (since,)):
        if isinstance(items.get(r["item_key"]), (VocabItem, FormItem)):
            tally[r["item_key"]].append(r["correct"])
    allowed, _ = gate(conn, catalog)
    weak = []
    for k, v in tally.items():
        wrong = v.count(0)
        if wrong >= 2 or (wrong and v[-1] == 0):
            label = _item_label(items[k], ui_lang)
            st = states.get(k)
            # open: the item can be practised now (Progress's "practise these" sends exactly the open ones)
            weak.append({"item_key": k, **label, "tries": len(v), "wrong": wrong, "last_right": bool(v[-1]),
                         "status": status_of(st), "open": bool(allowed(k, items[k])),
                         "say": (items[k].say or items[k].el) if isinstance(items[k], VocabItem)
                         else next(iter(items[k].answer.values()))[0]})
    weak.sort(key=lambda x: (x["last_right"], -x["wrong"], -x["tries"]))

    submissions = conn.execute("SELECT kind, COUNT(*) AS n, SUM(status='marked') AS marked FROM submissions GROUP BY kind").fetchall()
    return {
        "today": iso,
        "first": not total["n"] and not reading,
        "since": (total["first"] or "")[:10] or None,
        "totals": {"answers": total["n"], "minutes": round((total["ms"] or 0) / 60000),
                   "accuracy": round((total["right"] or 0) / total["checked"], 3) if total["checked"] else None,
                   "days": len(every_day),
                   "lookups_30": conn.execute("SELECT COUNT(*) FROM lookups WHERE ts >= ?", (cut,)).fetchone()[0]},
        "streak": streaks(every_day, today),
        "budget_minutes_week": plan.budget_minutes_week(profile),
        "days": days,
        "weeks": weeks,
        "words": counts(VocabItem),
        "verbs": counts(FormItem),
        "course": course,
        "due": due,
        "overdue": overdue,
        "areas": areas,
        "readiness": ready,
        "target_exam": profile.get("target_exam"),
        "weak": weak[:WEAK_MAX],
        "submissions": {r["kind"]: {"total": r["n"], "marked": r["marked"] or 0} for r in submissions},
    }
