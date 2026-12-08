"""Level tests and the Exam screen's next step (docs/design/EXAM-AND-LEVEL-TESTS.md)."""

import json
from datetime import date, datetime
from types import SimpleNamespace

import pytest

from oknos import db, exams, levels, mock, nextstep, packs, readiness


def _clock(d: date, hour: int = 9):
    db.set_clock(lambda: datetime(d.year, d.month, d.day, hour, 0, 0))


def _write(root, rel, data):
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return path


def _tf(i, task="a2ltr.reading.notices_tf", level="A2", n=2):
    return {"id": f"tf-{i}", "type": "true_false", "skill": "reading", "exam_task": task, "level": level,
            "stimulus": {"text": f"Ανακοίνωση {i}: Το γραφείο είναι κλειστό τη Δευτέρα."},
            "statements": [{"el": f"Πρόταση {j}.", "answer": j % 2 == 0} for j in range(n)]}


def _gap(i, level="A2"):
    return {"id": f"gap-{i}", "type": "gap_bank", "skill": "reading", "exam_task": "a2ltr.reading.gapbank", "level": level,
            "text": "Το φαρμακείο είναι {1} σήμερα.", "bank": ["ανοιχτό", "κλειστό"], "answer": {"1": "ανοιχτό"}}


def _pack(learner, pack_id, items, mock_only=False):
    _write(learner, f"generated/{pack_id}/pack.json", {
        "id": pack_id, "title": {"en": pack_id}, "version": 1, "levels": ["A1", "A2", "B1"],
        "visibility": "generated", "licence": "private", "source": "test", **({"mock_only": True} if mock_only else {})})
    _write(learner, f"generated/{pack_id}/items/a.json", items)


# ---------- blueprints ----------

def test_level_blueprints_load_apart_from_the_exams():
    assert set(exams.load_blueprints()) == {"a2ltr", "b1-keg", "b2-keg"}
    lv = exams.level_blueprints()
    assert list(lv) == ["level-a1", "level-a2", "level-b1", "level-b2"]
    assert [b.after_stage for b in lv.values()] == ["lesson-12", "lesson-24", "b1-bridge", "b2-13"]
    assert lv["level-b2"].exam == "b2-keg" and lv["level-b2"].task_for_tag("b2keg.use.extra_word").id == "lt-b2.use.extra_word"
    assert exams.find("level-a2").exam == "a2ltr" and exams.find("a2ltr").kind == "exam"
    for bp in lv.values():
        assert bp.pass_rule.unit_min_share == 0.6 and bp.pass_rule.units_needed == len(bp.units)
        assert all(u.technique.en and u.technique.tr for u in bp.units)
    a2 = lv["level-a2"]
    # the A2 test's tasks take the real exam's tags, so its answers count for readiness too
    assert a2.task_for_tag("a2ltr.reading.notices_tf").id == "lt-a2.reading.notices_tf"
    assert a2.task_for_tag("a2ltr.writing.email_friendly").id == "lt-a2.writing.email"
    assert a2.task_for_tag("b1keg.reading.tf") is None
    every = exams.load_blueprints(levels=True)
    exam_tasks = {t for b in every.values() if b.kind == "exam" for t in b.task_ids()}
    assert {t for b in lv.values() for u in b.units for x in u.tasks for t in x.accepts} <= exam_tasks
    assert "lt-a1.reading.notices_tf" in exams.all_task_ids()


def test_band_is_one_binomial_standard_error_at_the_line():
    a2 = exams.find("level-a2")
    reading = a2.unit("reading")  # 16 questions, out of 20, line 60%
    assert levels.band(reading, 0.6) == pytest.approx(20 * (0.24 / 16) ** 0.5, abs=0.01)
    assert levels.band(a2.unit("writing"), 0.6) is None
    se = 2.45
    assert levels.part_state(15.0, 12, se, None) == "secure"
    assert levels.part_state(13.0, 12, se, None) == "close_above"
    assert levels.part_state(11.0, 12, se, None) == "close_below"
    assert levels.part_state(9.0, 12, se, None) == "below"
    assert levels.part_state(None, 12, se, "waiting_for_coach") == "waiting"
    assert levels.part_state(14.0, 12, None, None) == "secure"  # a part the coach marks: no band


# ---------- a level test run ----------

def test_a_level_test_runs_as_a_mock_and_counts_for_the_exam(learner, catalog):
    from test_scheduler import _answer

    items = [_tf(i) for i in range(5)] + [_gap(1)]
    _pack(learner, "lt", items, mock_only=True)
    keys = [f"lt/tf-{i}" for i in range(5)] + ["lt/gap-1"]
    _write(learner, "coach/mocks/a2-form-x.json", {"id": "a2-form-x", "blueprint": "level-a2", "created": "2026-12-05",
                                                    "sections": [{"unit": "reading", "items": keys}]})
    catalog = packs.load_all()
    defs = mock.definitions(catalog)
    form = next(d for d in defs if d["id"] == "a2-form-x")
    assert form["ok"], form["problems"]
    conn = db.open_db()
    packs.sync_items(conn, catalog)
    # kept for the test: never served as practice before it is taken
    assert not {k for k, _, _ in packs.servable(catalog, "en")} & set(keys)

    road = levels.view(conn, catalog)
    lv = next(r for r in road if r["id"] == "level-a2")
    assert lv["next_form"] == "a2-form-x" and lv["taken_parts"] == 0 and lv["passed"] is None

    _clock(date(2026, 12, 5))
    run = mock.start_run(conn, catalog, "a2-form-x")
    sid = mock.start_section(conn, catalog, run, "reading")
    view = mock.section_view(conn, sid)
    for card in view["cards"]:
        item = catalog.items[card["item_key"]][1]
        mock.save_answer(conn, catalog, sid, card["item_key"], _answer(card, item, True))
    res = mock.close_section(conn, catalog, sid, "learner")
    assert res["points"] == pytest.approx(20.0) and set(res["tasks"]) == {"lt-a2.reading.notices_tf",
                                                                           "lt-a2.reading.gapbank"}
    lv = next(r for r in levels.view(conn, catalog) if r["id"] == "level-a2")
    part = next(p for p in lv["parts"] if p["unit"] == "reading")
    assert part["state"] == "secure" and part["points"] == pytest.approx(20.0)
    assert lv["passed"] is None and lv["taken_parts"] == 1  # the other parts are not taken yet
    assert lv["early"]  # no curriculum progress given: taken before the level's end
    # the answers are first attempts of A2 exam tasks: evidence for the A2 + history exam
    unit = next(u for u in readiness.for_blueprint(conn, catalog, exams.find("a2ltr"))["units"] if u["unit"] == "reading")
    assert unit["evidence"] == 6 and unit["timed"] == 6


# ---------- the next step ----------

def _prog(level="A1", order=7, chapter_read=False):
    stages = []
    for i in range(26):
        lvl = "A1" if i <= 12 else "A2" if i <= 24 else "B1"
        sid = "intro" if i == 0 else "b1-bridge" if i == 25 else f"lesson-{i:02d}"
        stages.append({"id": sid, "order": i, "level": lvl, "title": {"en": sid}, "share": 0.5,
                       "chapter": {"read": chapter_read and i == order, "opened": False, "minutes": 20}})
    return SimpleNamespace(current=order, stages=stages, curriculum=None)


def _level(lid, lvl, reached=False, parts=None, next_form="f1", running=None):
    parts = parts or []
    return {"id": lid, "level": lvl, "short": lvl, "reached": reached, "taken_parts": sum(1 for p in parts if p["points"] is not None),
            "next_form": next_form, "running_run": running, "minutes": 47, "parts": parts}


def _decide(learner, catalog, **kw):
    conn = db.open_db()
    packs.sync_items(conn, catalog)
    args = {"prog": _prog(), "ready": {}, "levels": [_level("level-a1", "A1"), _level("level-a2", "A2")],
            "defs": [], "runs": [], "candidates": [], "next_action": {"kind": "read", "stage": "lesson-08"}}
    args.update(kw)
    return nextstep.decide(conn, catalog, {"target_exam": "a2ltr"}, today=date(2026, 12, 5), **args)


def test_before_the_exam_level_the_next_step_is_the_book(learner, catalog):
    step = _decide(learner, catalog)
    assert step["rule"] == 6 and step["kind"] == "book"
    assert step["action"] == {"type": "read", "stage": "lesson-08"}
    assert step["params"]["exam_level"] == "A2" and step["params"]["lessons_to_go"] == 6  # lessons 7–12
    assert step["secondary"]["mock_id"] == "f1"  # the A1 test, early


def test_an_open_part_and_marks_come_first(learner, catalog):
    runs = [{"run_id": 3, "blueprint": "level-a1", "status": "running", "finished_at": None,
             "sections": [{"unit": "listening", "state": "open", "result": None}]}]
    assert _decide(learner, catalog, runs=runs)["action"] == {"type": "mock_run", "run_id": 3}
    runs[0]["sections"][0] = {"unit": "writing", "state": "closed", "result": {"status": "waiting_for_coach"}}
    step = _decide(learner, catalog, runs=runs)
    assert step["rule"] == 2 and step["action"] == {"type": "coach", "action": "mark"}


def test_a_finished_level_brings_its_test(learner, catalog):
    step = _decide(learner, catalog, prog=_prog(order=13), levels=[_level("level-a1", "A1", reached=True)])
    assert step["rule"] == 4 and step["action"] == {"type": "mock_start", "mock_id": "f1"}


def test_a_weak_part_is_practised_then_retaken_from_another_form(learner, catalog):
    part = {"unit": "listening", "skill": "listening", "points": 10.0, "out_of": 20, "line": 12, "state": "below",
            "date": "2026-12-03"}
    lv = _level("level-a1", "A1", reached=True, parts=[part], next_form="f2")
    step = _decide(learner, catalog, prog=_prog(order=13), levels=[lv])
    assert step["rule"] == 5 and step["kind"] == "level_practise"
    assert step["action"]["what"] == "listening" and step["params"]["retake_in"] == 5
    part["date"] = "2026-11-25"
    step = _decide(learner, catalog, prog=_prog(order=13), levels=[lv])
    assert step["kind"] == "level_retake" and step["action"] == {"type": "mock_start", "mock_id": "f2", "unit": "listening"}


def test_an_exam_close_by_asks_for_a_mock_official_only_at_the_end(learner, catalog):
    defs = [{"id": "own", "blueprint": "a2ltr", "ok": True, "official": False},
            {"id": "2026a", "blueprint": "a2ltr", "ok": True, "official": True}]
    cand = [{"exam": "a2ltr", "weeks_left": 7.5, "date": "2027-01-26"}]
    step = _decide(learner, catalog, candidates=cand, defs=defs)
    assert step["rule"] == 3 and step["action"]["mock_id"] == "own"  # keep the official paper for later
    cand[0]["weeks_left"] = 5
    assert _decide(learner, catalog, candidates=cand, defs=defs)["action"]["mock_id"] == "2026a"
    assert _decide(learner, catalog, candidates=cand, defs=[])["kind"] == "mock_ask"
    # before the last six weeks, with no mock of its own: an official paper only beyond the two kept
    papers = [{"id": y, "blueprint": "a2ltr", "ok": True, "official": True} for y in ("2026a", "2024", "2022")]
    cand[0]["weeks_left"] = 7.5
    assert _decide(learner, catalog, candidates=cand, defs=papers)["action"]["mock_id"] == "2026a"
    assert _decide(learner, catalog, candidates=cand, defs=papers[1:])["kind"] == "mock_ask"


def test_at_the_exam_level_a_unit_without_a_number_gets_its_tasks(learner, catalog, monkeypatch):
    ready = {"a2ltr": {"units": [
        {"unit": "history", "state": "no_evidence", "evidence": 0, "evidence_needed": 6, "marked_by": "app"},
        {"unit": "reading", "state": "no_evidence", "evidence": 2, "evidence_needed": 6, "marked_by": "app"}]}}
    real = nextstep.unseen_count
    monkeypatch.setattr(nextstep, "unseen_count", lambda c, k, l, e, u: 0 if u == "history" else real(c, k, l, e, u))
    step = _decide(learner, catalog, prog=_prog(order=15), ready=ready)
    # no unseen history tasks left at A2: ask the coach for more
    assert step["rule"] == 7 and step["kind"] == "evidence_ask" and step["params"]["unit"] == "history"
    ready["a2ltr"]["units"] = ready["a2ltr"]["units"][1:]
    step = _decide(learner, catalog, prog=_prog(order=15), ready=ready)
    assert step["kind"] == "evidence" and step["action"] == {"type": "exam_practice", "exam": "a2ltr", "unit": "reading"}
    assert step["params"]["need"] == 4 and step["params"]["available"] >= 1


def test_the_biggest_gap_is_practised(learner, catalog):
    ready = {"a2ltr": {"units": [
        {"unit": "history", "state": "unclear", "estimate": 11, "low": 9, "pass_line": 10, "points": 20},
        {"unit": "reading", "state": "below", "estimate": 7, "low": 5, "pass_line": 10, "points": 20},
        {"unit": "listening", "state": "above", "estimate": 15, "low": 12, "pass_line": 10, "points": 20}]}}
    step = _decide(learner, catalog, prog=_prog(order=15), ready=ready)
    assert step["rule"] == 8 and step["params"]["unit"] == "reading"


def test_exam_practice_serves_the_units_unseen_items_at_level(learner, client):
    r = client.post("/api/session", json={"kind": "exam", "exam": "a2ltr", "unit": "reading", "minutes": 30})
    assert r.status_code == 200
    cards = r.json()["cards"]
    assert cards and all(c["exam_task"].startswith("a2ltr.reading.") for c in cards)
    catalog = packs.load_all()
    assert all(catalog.items[c["item_key"]][1].level in ("A2", "B1") for c in cards)
    assert client.post("/api/session", json={"kind": "exam", "exam": "a2ltr", "unit": "maths"}).status_code == 422


def test_exam_screen_carries_the_next_step_and_the_road(learner, client):
    data = client.get("/api/exam").json()
    assert data["next_step"]["rule"] in range(1, 10)
    assert [lv["id"] for lv in data["levels"]] == ["level-a1", "level-a2", "level-b1"]
    assert all(len(lv["parts"]) == len(exams.find(lv["id"]).units) for lv in data["levels"])
    assert {e["id"] for e in data["exams"]} == {"a2ltr", "b1-keg"}


def test_the_report_carries_the_road_and_the_next_step(learner, catalog):
    from oknos import report

    conn = db.open_db()
    packs.sync_items(conn, catalog)
    rep = report.build(conn, catalog)
    assert [lv["id"] for lv in rep["level_tests"]] == ["level-a1", "level-a2", "level-b1"]
    assert rep["next_step"]["rule"] in range(1, 10) and rep["next_step"]["exam"] in ("a2ltr", "b1-keg")


def test_the_shipped_a1_form_is_a_valid_level_test(full_catalog):
    from oknos import lint

    pack = next(p for p in full_catalog.packs if p.id == "level-tests")
    assert pack.manifest.mock_only and pack.manifest.visibility == "open"
    assert lint.lint_tags(pack)[0] == []
    form = next(d for d in mock.definitions(full_catalog) if d["id"] == "a1-form-1")
    assert form["ok"], form["problems"]
    assert form["blueprint"] == "level-a1" and not form["official"]  # ours and open, not an official paper
    bp = exams.find("level-a1")
    counts = {}
    for k in (k for k in full_catalog.items if k.startswith("level-tests/a1f1-")):
        item = full_catalog.items[k][1]
        task = bp.task_for_tag(item.exam_task)
        counts[task.id] = counts.get(task.id, 0) + mock.parts_of(item)
    assert counts == {t.id: t.questions for u in bp.units for t in u.tasks}
    # never served as practice before its test is taken
    assert not any(k.startswith("level-tests/") for k, _, _ in packs.servable(full_catalog, "en"))


def test_a_closed_part_shows_its_answers_and_why_but_not_before(learner, client):
    from test_scheduler import _answer

    _pack(learner, "lt", [{**_tf(i), "explain": {"en": "The notice says Monday.", "tr": "Duyuru pazartesi diyor."}} for i in range(3)],
          mock_only=True)
    _write(learner, "coach/mocks/r1.json", {"id": "r1", "blueprint": "level-a2", "created": "2026-12-05",
                                             "sections": [{"unit": "reading", "items": [f"lt/tf-{i}" for i in range(3)]}]})
    client.post("/api/reload")
    catalog = packs.load_all()
    run = client.post("/api/mocks/r1/start", json={}).json()
    sec = client.post(f"/api/mock-runs/{run['run_id']}/sections/reading", json={}).json()
    sid = sec["section_id"]
    assert client.get(f"/api/mock-sections/{sid}/review").status_code == 409  # not while it is open
    for n, card in enumerate(sec["cards"]):
        item = catalog.items[card["item_key"]][1]
        client.post(f"/api/mock-sections/{sid}/answer", json={"item_key": card["item_key"], "response": _answer(card, item, n != 1)})
    client.post(f"/api/mock-sections/{sid}/close", json={"by": "learner"})
    review = client.get(f"/api/mock-sections/{sid}/review").json()["items"]
    assert len(review) == 3 and all(len(r["questions"]) == 2 for r in review)
    assert [all(q["right"] for q in r["questions"]) for r in review].count(False) == 1
    assert {q["answer"] for r in review for q in r["questions"]} <= {"ΣΩΣΤΟ", "ΛΑΘΟΣ"}
    assert review[0]["explain"]["en"] == "The notice says Monday."


def test_a_level_passed_early_counts_its_lessons_done_only_when_asked(learner, catalog, monkeypatch):
    from oknos import curriculum

    conn = db.open_db()
    packs.sync_items(conn, catalog)
    prog = curriculum.progress(conn, catalog)
    with pytest.raises(ValueError):  # not passed: nothing is counted
        levels.count_done(conn, catalog, prog, "level-a1")
    a1 = exams.find("level-a1")
    ids = [s["id"] for s in prog.stages]
    monkeypatch.setattr(a1, "after_stage", ids[3])  # the open course has no lesson-12: its fourth stage
    passed = [{"id": "level-a1", "passed": True,
               "parts": [{"points": 15.0, "out_of": 20}, {"points": 16.0, "out_of": 20}]}]
    monkeypatch.setattr(levels, "view", lambda *a, **k: passed)
    added = levels.count_done(conn, catalog, prog, "level-a1")
    assert added == ids[:4]
    assert curriculum.progress(conn, catalog).current >= 4
    assert levels.count_done(conn, catalog, prog, "level-a1") == []  # counted once


def test_home_carries_the_exam_step(learner, client):
    home = client.get("/api/home").json()
    assert home["exam_step"]["rule"] in range(1, 10)
    assert all("level" in b for b in home["readiness"].values())


def test_with_every_form_taken_the_next_step_asks_the_coach_for_one(learner, catalog):
    step = _decide(learner, catalog, prog=_prog(order=13), levels=[_level("level-a1", "A1", reached=True, next_form=None)])
    assert step["kind"] == "level_form_ask" and step["action"] == {"type": "coach", "action": "level-test"}
    from oknos import actions

    assert actions.ACTIONS["level-test"].skill == "level-test"


def test_validate_notes_a_categorise_key_in_listed_order(tmp_path):
    from oknos import lint

    root = tmp_path / "p"
    _write(root, "pack.json", {"id": "p", "title": {"en": "p"}, "version": 1, "levels": ["A2"], "visibility": "generated",
                               "licence": "private", "source": "t"})
    _write(root, "items/a.json", [{"id": "places", "type": "categorise", "skill": "listening", "level": "A2",
                                   "exam_task": "a2ltr.listening.places", "categories": ["α", "β", "γ", "δ"],
                                   "items": ["ένα", "δύο", "τρία"], "answer": [0, 1, 2]}])
    pack, problems, _ = packs.load_pack(root, "generated")
    assert any("listed order" in n for n in lint.lint_tags(pack)[1])


# ---------- a course's own level test (Oknos B1 and B2, 2026-12-08) ----------

def _course(cid, prefix, level, order=0, read_last=False):
    """A course of 13 stages <prefix>-01 … <prefix>-13 at one level, as curriculum.progress gives it."""
    stages = [{"id": f"{prefix}-{i:02d}", "order": i - 1, "level": level, "title": {"en": f"{prefix}-{i:02d}"},
               "share": 0.5, "chapter": {"read": read_last and i == 13, "opened": False, "minutes": 20}}
              for i in range(1, 14)]
    return SimpleNamespace(current=order, stages=stages, curriculum=SimpleNamespace(id=cid))


def test_a_level_test_closes_its_stage_in_each_course():
    b1, b2 = exams.find("level-b1"), exams.find("level-b2")
    assert b1.stage_in("oknos-book") == b1.stage_in("open-a1-b1") == b1.stage_in(None) == "b1-bridge"
    assert b1.stage_in("oknos-b1") == "b1-13"
    assert b2.stage_in("oknos-b2") == "b2-13"
    assert levels.stage_of(b1, _course("oknos-b1", "b1", "B1")) == "b1-13"
    assert levels.stage_of(b1, _prog()) == "b1-bridge"  # a course without its own entry: the book's stage


def test_the_road_holds_the_tests_of_the_active_course(learner, catalog):
    conn = db.open_db()
    packs.sync_items(conn, catalog)

    def ids(prog):
        return [lv["id"] for lv in levels.view(conn, catalog, prog, defs=[])]

    assert ids(_prog()) == ["level-a1", "level-a2", "level-b1"]  # the book: no B2 test
    assert ids(_course("oknos-b1", "b1", "B1")) == ["level-b1"]
    assert ids(_course("oknos-b2", "b2", "B2")) == ["level-b2"]

    lv = levels.view(conn, catalog, _course("oknos-b1", "b1", "B1", order=5), defs=[])[0]
    assert lv["after_stage"] == "b1-13" and lv["after_title"] == {"en": "b1-13"} and not lv["reached"]
    lv = levels.view(conn, catalog, _course("oknos-b1", "b1", "B1", order=12, read_last=True), defs=[])[0]
    assert lv["reached"]  # the course's last chapter read
    lv = levels.view(conn, catalog, _course("oknos-b2", "b2", "B2", order=12, read_last=True), defs=[])[0]
    assert lv["id"] == "level-b2" and lv["after_stage"] == "b2-13" and lv["reached"]
    assert [p["unit"] for p in lv["parts"]] == ["reading", "use", "listening", "writing", "speaking"]


def test_at_the_end_of_a_course_its_test_is_the_next_step(learner, catalog):
    # Oknos B2 at its end, aiming at A2 + history: the course's own test, even above the exam's level
    prog = _course("oknos-b2", "b2", "B2", order=12, read_last=True)
    step = _decide(learner, catalog, prog=prog, levels=[_level("level-b2", "B2", reached=True, next_form="b2-form-1")],
                   next_action=None)
    assert step["rule"] == 4 and step["action"] == {"type": "mock_start", "mock_id": "b2-form-1"}
    assert step["changes"] == {"kind": "level", "id": "level-b2"}
    prog = _course("oknos-b1", "b1", "B1", order=12, read_last=True)
    step = _decide(learner, catalog, prog=prog, levels=[_level("level-b1", "B1", reached=True, next_form="b1-form-1")],
                   next_action=None)
    assert step["rule"] == 4 and step["action"]["mock_id"] == "b1-form-1"
    # in the book, the B1 test is still left to those who aim at B1
    step = _decide(learner, catalog, prog=_prog(order=25), levels=[_level("level-b1", "B1", reached=True)],
                   next_action=None)
    assert step["rule"] != 4


def test_a_course_test_passed_early_counts_that_courses_chapters(learner, catalog, monkeypatch):
    conn = db.open_db()
    packs.sync_items(conn, catalog)
    prog = _course("oknos-b1", "b1", "B1", order=2)
    passed = [{"id": "level-b1", "passed": True, "parts": [{"points": 20.0, "out_of": 25}, {"points": 18.0, "out_of": 25}]}]
    monkeypatch.setattr(levels, "view", lambda *a, **k: passed)
    added = levels.count_done(conn, catalog, prog, "level-b1")
    assert added == [f"b1-{i:02d}" for i in range(1, 14)]  # up to b1-13, not the book's bridge
    assert {r[0] for r in conn.execute("SELECT curriculum FROM stage_checks")} == {"oknos-b1"}


def test_the_shipped_b2_forms_are_valid_level_tests(full_catalog):
    bp = exams.find("level-b2")
    want = {t.id: t.questions for u in bp.units for t in u.tasks}
    defs = {d["id"]: d for d in mock.definitions(full_catalog)}
    for n in (1, 2, 3):
        form = defs[f"b2-form-{n}"]
        assert form["ok"], form["problems"]
        assert form["blueprint"] == "level-b2" and not form["official"]
        counts = {}
        for k in (k for k in full_catalog.items if k.startswith(f"level-tests/b2f{n}-")):
            item = full_catalog.items[k][1]
            assert item.level == "B2" and item.exam_task.startswith("b2keg.")  # they count for the B2 exam too
            task = bp.task_for_tag(item.exam_task)
            counts[task.id] = counts.get(task.id, 0) + mock.parts_of(item)
        assert counts == want
