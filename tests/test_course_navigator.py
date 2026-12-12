"""The Book's course navigator (2026-12-12, the UI redesign §1): every course, its levels and lessons,
read without changing the active course; a chapter of another course previewed without a read."""

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def book_client(open_book):
    from oknos.server import create_app

    with TestClient(create_app(), base_url="http://127.0.0.1:8642") as c:
        yield c


def _profile_course():
    from oknos import curriculum

    return curriculum._profile().get("curriculum")


def _reads(cid):
    from oknos import curriculum, db

    conn = db.open_db()
    try:
        return dict(curriculum.chapter_reads(conn, cid))
    finally:
        conn.close()


def test_the_catalogue_lists_every_course_in_order_with_its_levels(book_client):
    out = book_client.get("/api/courses").json()
    ids = [c["id"] for c in out["courses"]]
    assert ids[:3] == ["oknos-book", "oknos-b1", "oknos-b2"]
    assert "open-a1-b1" in ids and ids.index("open-a1-b1") > 2  # the shorter course, after the book's chain
    assert out["active"] == "oknos-book"
    by = {c["id"]: c for c in out["courses"]}
    assert by["oknos-book"]["levels"] == ["A1", "A2", "B1"] and by["oknos-book"]["active"] is True
    assert by["oknos-b1"]["levels"] == ["B1"] and by["oknos-b1"]["active"] is False
    assert by["oknos-book"]["optional"] == 3 and by["oknos-book"]["stages"] == 29


def test_another_course_loads_without_becoming_active(book_client):
    before = _profile_course()
    b2 = book_client.get("/api/courses/oknos-b2").json()
    assert b2["curriculum"] == "oknos-b2" and b2["active"] is False
    assert [s["id"] for s in b2["stages"]][:2] == ["b2-01", "b2-02"]
    assert {"state", "chapter", "core", "learned", "share", "optional"} <= set(b2["stages"][0])
    assert "pictures" in b2
    assert [(c["id"], c["active"]) for c in b2["courses"]][:3] == [
        ("oknos-book", True), ("oknos-b1", False), ("oknos-b2", False)]
    # nothing changed: the profile, the active course, the stage checks
    assert _profile_course() == before
    assert book_client.get("/api/curriculum").json()["curriculum"] == "oknos-book"
    assert book_client.get("/api/courses/oknos-book").json()["active"] is True


def test_an_unknown_course_is_a_404(book_client):
    assert book_client.get("/api/courses/nope").status_code == 404
    assert book_client.get("/api/courses/nope/chapters/b1-01").status_code == 404
    assert book_client.get("/api/courses/oknos-b1/chapters/nope").status_code == 404


def test_a_chapter_of_another_course_is_previewed_without_a_read(book_client):
    out = book_client.get("/api/courses/oknos-b1/chapters/b1-01").json()
    assert out["preview"] is True and out["active"] is False and out["curriculum"] == "oknos-b1"
    assert out["sections"] and out["read"] is None
    assert _reads("oknos-b1") == {}
    # the active course's chapter route still records an opening, as before
    book_client.get("/api/chapters/intro")
    assert "intro" in _reads("oknos-book")


def test_a_preview_of_the_active_course_records_nothing_either(book_client):
    out = book_client.get("/api/courses/oknos-book/chapters/lesson-03").json()
    assert out["preview"] is True and out["active"] is True
    assert "lesson-03" not in _reads("oknos-book")


def test_the_same_stage_id_in_two_courses_stays_apart(book_client):
    """`b1-bridge` is a stage of the Oknos book and of the shorter open course."""
    book = book_client.get("/api/courses/oknos-book").json()
    short = book_client.get("/api/courses/open-a1-b1").json()
    assert "b1-bridge" in [s["id"] for s in book["stages"]] and "b1-bridge" in [s["id"] for s in short["stages"]]
    assert book["curriculum"] != short["curriculum"]


def test_study_this_course_is_the_one_switch(book_client):
    assert book_client.post("/api/settings", json={"changes": {"curriculum": "oknos-b1"}}).status_code == 200
    out = book_client.get("/api/courses").json()
    assert out["active"] == "oknos-b1"
    assert [c["id"] for c in out["courses"] if c["active"]] == ["oknos-b1"]
