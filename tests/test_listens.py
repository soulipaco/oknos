"""Listened, in progress, unplayed (2026-12-12, the UI redesign §3.3–3.4): kept in the local database so the
phone and the computer agree, a completion apart from the place, and never an answer."""

import json

from oknos import db, listens, podcast
from test_podcast import _fake_render, script

PID = "open.first-words.tr"


def _episode(learner, rendered="2026-11-24T19:00:00"):
    _fake_render(learner, script(), rendered=rendered)


def _post(client, event, **kw):
    r = client.post(f"/api/podcasts/{PID}/listen", json={"event": event, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def test_an_episode_starts_unplayed_and_the_listing_carries_what_was_heard(client, learner):
    _episode(learner)
    assert client.get("/api/podcasts").json()["listens"] == {}
    row = _post(client, "progress", position=96.5)
    assert row["status"] == "in_progress" and row["position"] == 96.5
    got = client.get("/api/podcasts").json()["listens"][PID]
    assert got["status"] == "in_progress" and got["position"] == 96.5


def test_a_few_seconds_are_not_in_progress(client, learner):
    _episode(learner)
    assert _post(client, "progress", position=3)["status"] == "unplayed"


def test_the_end_completes_it_and_a_late_place_never_takes_that_away(client, learner):
    _episode(learner)
    _post(client, "progress", position=500)
    done = _post(client, "ended")
    assert done["status"] == "listened" and done["position"] == 0 and done["listened_at"]
    # a replay, or a save that arrives after the end, keeps "listened"
    late = _post(client, "progress", position=120)
    assert late["status"] == "listened" and late["position"] == 120


def test_mark_listened_mark_unplayed_and_undo(client, learner):
    _episode(learner)
    _post(client, "progress", position=200)
    marked = _post(client, "listened")
    assert marked["status"] == "listened"
    gone = _post(client, "unplayed")
    assert gone["status"] == "unplayed" and gone["position"] == 0 and gone["listened_at"] is None
    back = _post(client, "restore", listened_at=marked["listened_at"], position=0)
    assert back["status"] == "listened" and back["listened_at"] == marked["listened_at"]
    assert back["rev"] > marked["rev"]


def test_a_new_rendering_starts_the_place_again_and_says_the_listened_one_was_earlier(client, learner):
    _episode(learner, rendered="2026-11-24T19:00:00")
    _post(client, "progress", position=300)
    _episode(learner, rendered="2026-12-01T10:00:00")
    got = client.get("/api/podcasts").json()["listens"][PID]
    assert got["status"] == "unplayed" and got["position"] == 0
    _post(client, "listened")
    _episode(learner, rendered="2026-12-05T10:00:00")
    got = client.get("/api/podcasts").json()["listens"][PID]
    assert got["status"] == "listened" and got["earlier"] is True


def test_listening_is_never_an_answer(client, learner):
    _episode(learner)
    conn = db.open_db()
    try:
        before = [conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("attempts", "review_state", "stage_checks")]
    finally:
        conn.close()
    _post(client, "progress", position=40)
    _post(client, "ended")
    conn = db.open_db()
    try:
        after = [conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("attempts", "review_state", "stage_checks")]
    finally:
        conn.close()
    assert after == before


def test_an_unknown_episode_or_event_is_refused(client, learner):
    _episode(learner)
    assert client.post("/api/podcasts/nothing/listen", json={"event": "ended"}).status_code == 404
    assert client.post(f"/api/podcasts/{PID}/listen", json={"event": "skip"}).status_code == 422


def test_an_episode_without_a_course_gets_the_one_course_that_has_its_stage(client, learner):
    """The script names no course: the listing names it when exactly one course has that stage."""
    raw = script()
    raw.pop("curriculum", None)
    _fake_render(learner, raw)
    meta = json.loads((learner / "podcasts" / PID / "episode.json").read_text(encoding="utf-8"))
    meta.update(kind="chapter", stage="first-words", curriculum=None)
    (learner / "podcasts" / PID / "episode.json").write_text(json.dumps(meta), encoding="utf-8")
    ep = client.get("/api/podcasts").json()["episodes"][0]
    assert ep["curriculum"] == "open-a1-b1"


def test_the_listens_table_holds_one_row_per_episode(learner):
    conn = db.open_db()
    try:
        listens.record(conn, "x.y", "progress", 10)
        listens.record(conn, "x.y", "progress", 20)
        assert conn.execute("SELECT COUNT(*) FROM podcast_listens").fetchone()[0] == 1
        assert listens.get(conn, "x.y")["position"] == 20
    finally:
        conn.close()
    assert podcast.ID.match("x.y")
