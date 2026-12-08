"""The B1 and B2 courses (2026-12-08): B2 as a level, the odd_word task, the courses after the book."""

import json

import pytest

from oknos import checking, curriculum, exams, lint, packs, session
from oknos.packs import OddWordItem


def _odd(**over):
    data = {"id": "x", "type": "odd_word", "skill": "grammar", "level": "B2", "topics": [],
            "lines": [{"el": "Γι' αυτό σας παρακαλούμε να μην δεν ανάβετε φακούς.", "answer": "δεν"},
                      {"el": "Μετά τη δύση απαγορεύεται να η είσοδος να.", "answer": "να"}]}
    return OddWordItem.model_validate({**data, **over})


def test_an_odd_word_line_must_hold_its_answer():
    with pytest.raises(ValueError, match="not a word of the line"):
        _odd(lines=[{"el": "Η ομάδα μας ενημερώνει.", "answer": "της"}])
    item = _odd()
    assert packs.words_of(item.lines[0].el)[:2] == ["Γι'", "αυτό"]  # an elided word stays one word
    assert item.right_index(0) == 6


def test_an_odd_word_answer_is_a_word_position_per_line():
    item = _odd()
    right = checking.check(item, {}, {"answers": [6, 4]})
    assert right.correct and right.answer == [6, 4]
    # the same word twice in a line: either one is right; a wrong word is wrong
    assert checking.check(item, {}, {"answers": [6, 7]}).parts == [True, True]
    assert checking.check(item, {}, {"answers": [5, 0]}).parts == [False, False]
    with pytest.raises(checking.CheckError):
        checking.check(item, {}, {"answers": [6]})


def test_an_odd_word_card_cuts_each_line_into_tappable_words():
    import random

    card = session.task_card("p/x", _odd(), random.Random(1))
    first = card["lines"][0]
    assert "".join(p["t"] for p in first) == "Γι' αυτό σας παρακαλούμε να μην δεν ανάβετε φακούς."
    assert [p["t"] for p in first if p["w"]][6] == "δεν"


def test_the_b2_blueprint_loads_with_what_b2_adds_over_b1():
    bps = exams.load_blueprints()
    b2 = bps["b2-keg"]
    assert b2.level == "B2" and b2.total_points == sum(u.points for u in b2.units)
    assert b2.beyond_a2 and not b2.beyond_b1  # beyond_b1 is read into the one list the app uses
    assert b2.task("b2keg.use.extra_word")[1].types == ["odd_word"]
    speaking = b2.unit("speaking")
    assert [t.points for t in speaking.tasks] == [4, 8, 8] and not any(t.points_verified for t in speaking.tasks)


def test_the_b1_and_b2_courses_follow_the_book_and_are_never_the_default(full_catalog):
    found = curriculum.available(full_catalog)
    assert found["oknos-b1"].after == "oknos-book" and found["oknos-b2"].after == "oknos-b1"
    assert curriculum.active(full_catalog).id == "oknos-book"


def test_the_book_screen_offers_the_next_course(full_catalog):
    from oknos import db

    conn = db.open_db()
    try:
        out = curriculum.summary(conn, full_catalog)
    finally:
        conn.close()
    assert out["curriculum"] == "oknos-book"
    assert out["next_course"]["id"] == "oknos-b1" and out["next_course"]["ready"] is False


def test_a_learner_can_choose_the_b1_course(full_catalog, open_book):
    from oknos import settings

    settings.apply({"curriculum": "oknos-b1"}, full_catalog)
    assert curriculum.active(full_catalog).id == "oknos-b1"


def test_the_book_screen_lists_the_chain_and_switches_back(full_catalog, open_book):
    """From Oknos B2 the Book screen reaches B1 and the book again (2026-12-08: the switch went one way only);
    a chapter read in the book survives the round trip."""
    from oknos import db, settings

    def courses():
        conn = db.open_db()
        try:
            out = curriculum.summary(conn, full_catalog)
        finally:
            conn.close()
        return out["curriculum"], [(c["id"], c["active"]) for c in out["courses"]]

    conn = db.open_db()
    try:
        first = curriculum.progress(conn, full_catalog).stages[0]["id"]
        curriculum.mark_read(conn, "oknos-book", first, 1, finished=True)
    finally:
        conn.close()
    assert courses() == ("oknos-book", [("oknos-book", True), ("oknos-b1", False), ("oknos-b2", False)])
    settings.apply({"curriculum": "oknos-b2"}, full_catalog)
    assert courses() == ("oknos-b2", [("oknos-book", False), ("oknos-b1", False), ("oknos-b2", True)])
    settings.apply({"curriculum": "oknos-book"}, full_catalog)
    assert courses()[0] == "oknos-book"
    conn = db.open_db()
    try:
        assert curriculum.chapter_reads(conn, "oknos-book")[first]["finished_at"]
    finally:
        conn.close()


def test_a_sigma_before_an_apostrophe_or_a_hyphen_is_not_a_words_end():
    assert lint.check_text("Δώσ' μου το κινητό. θά-λασ-σα, το θέμα -ησ-") == ([], [])
    assert lint.check_text("Ο φίλοσ μου")[0]


def test_the_b1_and_b2_packs_are_open_and_valid():
    for pid in ("oknos-b1", "oknos-b2"):
        manifest = json.loads((packs.paths.CONTENT_DIR / "open" / pid / "pack.json").read_text(encoding="utf-8"))
        assert manifest["visibility"] == "open" and manifest["licence"] == "CC-BY-SA-4.0"


def test_b2_is_tracked_only_by_a_learner_who_aims_at_it():
    assert "b2-keg" not in exams.tracked({})
    assert "b2-keg" not in exams.tracked({"target_exam": "b1-keg", "curriculum": "oknos-b1"})
    assert "b2-keg" in exams.tracked({"target_exam": "b2-keg"})
    assert "b2-keg" in exams.tracked({"curriculum": "oknos-b2"})


def test_the_demo_learner_can_answer_every_task_type(full_catalog):
    """scripts/demo_learner.py answers with tests/test_scheduler.py's _answer: a type it does not know
    breaks the public demo's build (2026-12-08, odd_word)."""
    from test_scheduler import _answer

    seen = set()
    for key, (_, item) in full_catalog.items.items():
        if item.type in seen or item.type in ("vocab", "form"):
            continue
        seen.add(item.type)
        for right in (True, False):
            response = _answer({"type": item.type}, item, right)
            if item.type not in ("write", "speak"):
                assert checking.check(item, {}, response).correct is right, (key, right)
    assert seen >= packs.SUPPORTED_TYPES - {"vocab", "form"}


def test_validate_reports_markup_the_reader_cannot_draw():
    from oknos import chapters

    assert chapters.markup_left("*θέλω να **έρθετε*** «gelmenizi istiyorum»") == []
    assert chapters.markup_left("Metindeki ***Το παράξενο** είναι ότι…* cümlesi") == []
    assert chapters.markup_left("bir *açık kalan işaret") == ["bir *açık kalan işaret"]
    assert chapters.markup_left("[[καλά") == ["[[καλά"]


def test_the_book_extra_places_its_items_in_the_book_and_its_history_stages_are_optional(full_catalog):
    """oknos-book-extra (2026-12-08): A1–A2 items join the book's lessons by their stage: topic, and
    three short history chapters sit after lessons 19, 22 and 23 without blocking the way on."""
    cur = curriculum.available(full_catalog)["oknos-book"]
    ids = [s.id for s in cur.stages]
    for h, after in (("history-01", "lesson-19"), ("history-02", "lesson-22"), ("history-03", "lesson-23")):
        assert ids.index(h) == ids.index(after) + 1 and cur.stages[ids.index(h)].optional
        assert full_catalog.chapter("oknos-book", h) is not None
    placed = curriculum.assignment(cur, full_catalog)
    extra = [k for k in placed if k.startswith("oknos-book-extra/")]
    assert extra and all(placed[k] is not None for k in extra)
    item = next(k for k in extra if "stage:lesson-07" in full_catalog.items[k][1].topics)
    assert ids[placed[item]] == "lesson-07"


def test_an_optional_stage_never_blocks_the_next_one(full_catalog):
    from oknos import db

    cur = curriculum.available(full_catalog)["oknos-book"]
    ids = [s.id for s in cur.stages]
    conn = db.open_db()
    try:
        # every stage before history-01 passed by a check: the learner is at lesson-20, not held at history-01
        with conn:
            for sid in ids[: ids.index("history-01")]:
                conn.execute("INSERT INTO stage_checks(curriculum, stage, session_id, started_at, finished_at, score, passed) "
                             "VALUES ('oknos-book', ?, NULL, ?, ?, 1, 1)", (sid, db.now(), db.now()))
        prog = curriculum.progress(conn, full_catalog)
    finally:
        conn.close()
    assert prog.stages[prog.current]["id"] == "lesson-20"
    hist = next(s for s in prog.stages if s["id"] == "history-01")
    assert hist["optional"] and hist["state"] == "optional"
