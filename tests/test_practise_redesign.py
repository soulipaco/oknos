"""Stream 2 of the UI redesign (2026-12): Practise, Verbs, Words and Progress.

The engine's rules stay as they are (a reveal is never right; due before new); these are the new ways in."""

import sys
from pathlib import Path

from oknos import db, scheduler

sys.path.insert(0, str(Path(__file__).parent))
from test_scheduler import _answer  # noqa: E402

APP_JS = Path(__file__).resolve().parents[1] / "web" / "app.js"


def _answer_words(client, catalog, n=3, right=True):
    s = client.post("/api/session", json={"kind": "daily"}).json()
    cards = [c for c in s["cards"] if c["type"] == "vocab"][:n]
    for card in cards:
        item = catalog.items[card["item_key"]][1]
        client.post("/api/attempt", json={"session_id": s["session_id"], "item_key": card["item_key"], "card": card,
                                          "response": _answer(card, item, right)})
    client.post(f"/api/session/{s['session_id']}/end")
    return [c["item_key"] for c in cards]


# ---------- milestone 1: quick wins ----------

def test_review_with_nothing_due_goes_over_what_was_seen(learner, client, catalog):
    # a new learner has nothing to review at all: an honest empty answer, no fallback
    counts = client.get("/api/practise").json()
    assert counts["review"] == {"due": 0, "mistakes": 0, "seen": 0}
    s = client.post("/api/session", json={"kind": "choose", "what": "review", "minutes": 5}).json()
    assert s["cards"] == [] and s["fallback"] is None
    # right answers today: due later, so nothing is due and nothing was missed
    seen = _answer_words(client, catalog, 3, right=True)
    counts = client.get("/api/practise").json()
    assert counts["review"]["due"] == 0 and counts["review"]["mistakes"] == 0 and counts["review"]["seen"] == 3
    s = client.post("/api/session", json={"kind": "choose", "what": "review", "minutes": 5}).json()
    assert s["fallback"] == "familiar"
    assert s["cards"] and {c["item_key"] for c in s["cards"]} <= set(seen)


def test_review_with_mistakes_is_not_a_fallback(learner, client, catalog):
    wrong = _answer_words(client, catalog, 2, right=False)
    s = client.post("/api/session", json={"kind": "choose", "what": "review", "minutes": 5}).json()
    assert s["fallback"] is None and {c["item_key"] for c in s["cards"]} >= set(wrong) - {None}


def test_practice_is_also_spelled_practice():
    js = APP_JS.read_text(encoding="utf-8")
    assert 'practice: "practise"' in js.split("const SCREEN_ALIASES", 1)[1].split("\n", 1)[0]


def test_every_open_verb_form_has_a_speaker():
    js = APP_JS.read_text(encoding="utf-8")
    verbs = js.split("async function renderVerbs", 1)[1].split("\n}\n", 1)[0]
    assert "speakButton(" in verbs and "v_listen_form" in verbs


def test_missed_most_says_which_items_are_open(learner, client, catalog):
    wrong = _answer_words(client, catalog, 2, right=False)
    p = client.get("/api/progress").json()
    weak = {w["item_key"]: w for w in p["weak"]}
    assert set(wrong) <= set(weak)
    assert all(weak[k]["open"] is True and weak[k]["say"] for k in wrong)
    # "practise these" sends exactly those keys: a practice session of them and nothing else
    s = client.post("/api/session", json={"kind": "practice", "items": wrong}).json()
    assert [c["item_key"] for c in s["cards"]] == wrong


def test_learned_is_one_number_everywhere(learner, client, catalog):
    keys = _answer_words(client, catalog, 3, right=True)
    conn = db.open_db()
    with conn:  # one word secure (6+ days), one known (21+), one still learning
        conn.execute("UPDATE review_state SET interval_days=8 WHERE item_key=?", (keys[0],))
        conn.execute("UPDATE review_state SET interval_days=30 WHERE item_key=?", (keys[1],))
    conn.close()
    p = client.get("/api/progress").json()
    assert p["words"]["learned"] == p["words"]["secure"] + p["words"]["known"] == 2
    assert p["words"]["seen"] == 3
    assert client.get("/api/home").json()["progress"]["words_learned"] == 2
    words = client.get("/api/words").json()["words"]
    assert sum(w["status"] in ("secure", "known") for w in words) == 2
    assert scheduler.all_states(db.open_db())  # the states are untouched by reading them
