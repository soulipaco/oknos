"""Personal reviews attached to lessons (2026-12-12, the UI redesign §3.5–3.6): `covers` on a script and its
rendered episode, made from the items the episode actually rehearses, checked against the courses, and shown
under every lesson it covers."""

import json

from oknos import db, packs, podcast, podcast_material
from test_podcast import _fake_render, personal, write


def _catalog():
    return packs.load_all()


def _keys_of_stage(catalog, stage_id, n=2):
    """Words of a lesson (not pool extras): what an episode would rehearse."""
    from oknos import curriculum
    from oknos.packs import VocabItem

    conn = db.open_db()
    try:
        prog = curriculum.progress(conn, catalog)
    finally:
        conn.close()
    idx = prog.curriculum.index(stage_id)
    return prog.curriculum.id, [k for k, i in prog.assigned.items() if i == idx and k not in prog.pooled
                                and isinstance(catalog.items[k][1], VocabItem)][:n]


def test_a_script_may_name_the_lessons_it_covers(learner):
    raw = personal("daily", "2026-12-10") | {"covers": [{"curriculum_id": "open-a1-b1", "stage_id": "first-words"}],
                                             "items": ["open-alphabet/alpha"]}
    s = podcast.parse(raw)
    assert s.covers[0].stage_id == "first-words" and s.items == ["open-alphabet/alpha"]


def test_the_lessons_come_from_the_items_actually_used(open_book):
    catalog = _catalog()
    cid, keys = _keys_of_stage(catalog, "lesson-01")
    assert keys
    conn = db.open_db()
    try:
        covers, unplaced = podcast_material.covers_from_items(conn, catalog, keys + keys + ["nope/nothing"])
    finally:
        conn.close()
    assert covers == [{"curriculum_id": cid, "stage_id": "lesson-01"}]  # deduplicated
    assert unplaced == ["nope/nothing"]


def test_the_material_names_each_words_lesson(open_book):
    from oknos import scheduler

    catalog = _catalog()
    cid, keys = _keys_of_stage(catalog, "lesson-01", 1)
    conn = db.open_db()
    try:
        packs.sync_items(conn, catalog)
        with conn:
            scheduler.record(conn, keys[0], "vocab", False, 0.0)
        data = podcast_material.material(conn, catalog, "daily", db.today(), {"ui_lang": "en"})
    finally:
        conn.close()
    words = data["due"] + data["weak"] + data["new"]
    assert words and all("lesson" in w for w in words)
    assert {"curriculum_id": cid, "stage_id": "lesson-01"} in [w["lesson"] for w in words]
    assert any("covers" in r for r in data["rules"])


def test_link_writes_the_covers_and_keeps_a_rendered_episode_fresh(open_book):
    catalog = _catalog()
    cid, keys = _keys_of_stage(catalog, "lesson-01")
    raw = personal("daily", "2026-12-10") | {"items": keys}
    _fake_render(open_book, raw)
    assert podcast.episode(raw["id"])["stale"] is False
    conn = db.open_db()
    try:
        out = podcast_material.link(conn, catalog, raw["id"], write=True)
    finally:
        conn.close()
    assert out["covers"] == [{"curriculum_id": cid, "stage_id": "lesson-01"}] and out["written"]
    assert podcast.load(raw["id"]).covers[0].stage_id == "lesson-01"
    meta = podcast.episode(raw["id"])
    assert meta["stale"] is False and meta["covers"] == out["covers"]


def test_a_cover_of_an_unknown_lesson_is_a_problem(learner):
    raw = personal("daily", "2026-12-10") | {"covers": [{"curriculum_id": "open-a1-b1", "stage_id": "no-such-lesson"}]}
    write(learner, raw)
    assert any("no-such-lesson" in p for p in podcast.check(raw["id"])["problems"])


def test_the_listing_carries_the_covers_and_drops_one_no_course_has(client, learner):
    raw = personal("daily", "2026-12-10") | {"covers": [
        {"curriculum_id": "open-a1-b1", "stage_id": "first-words"},
        {"curriculum_id": "open-a1-b1", "stage_id": "gone-lesson"}]}
    d = _fake_render(learner, raw)
    meta = json.loads((d / "episode.json").read_text(encoding="utf-8"))
    meta["covers"] = raw["covers"]
    (d / "episode.json").write_text(json.dumps(meta), encoding="utf-8")
    ep = next(e for e in client.get("/api/podcasts").json()["episodes"] if e["id"] == raw["id"])
    assert ep["covers"] == [{"curriculum_id": "open-a1-b1", "stage_id": "first-words"}]


def test_backfill_links_only_what_it_can_be_sure_of(open_book):
    """A focus word that is exactly one lesson's word links that lesson; a word taught in two places, a
    free-text point or a word of no course links nothing."""
    from oknos import curriculum, greek
    from oknos.packs import VocabItem

    catalog = _catalog()
    conn = db.open_db()
    try:
        prog = curriculum.progress(conn, catalog)
        where: dict[str, set] = {}
        for k, (_, item) in catalog.items.items():
            if isinstance(item, VocabItem) and not k.startswith("open-alphabet/"):
                where.setdefault(greek.fold(item.el), set()).add(podcast_material.lesson_of(prog, k) and
                                                                 podcast_material.lesson_of(prog, k)["stage_id"])
        sure = next(el for el, st in where.items() if st == {"lesson-01"})
        unsure = next((el for el, st in where.items() if len(st) > 1), None)
        raw = personal("daily", "2026-12-10") | {"focus": [sure, "the accent on the last syllable", "ξξξξ"]
                                                 + ([unsure] if unsure else [])}
        write(open_book, raw)
        out = podcast_material.link(conn, catalog, raw["id"], backfill=True)
    finally:
        conn.close()
    assert out["covers"] == [{"curriculum_id": prog.curriculum.id, "stage_id": "lesson-01"}]
    assert out["written"] is False  # without --write it only says
