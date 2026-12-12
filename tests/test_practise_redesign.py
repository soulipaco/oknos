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


# ---------- milestone 2: answer before configuring ----------

def _count(table):
    conn = db.open_db()
    try:
        return conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
    finally:
        conn.close()


def test_a_first_round_teaches_new_words_and_writes_nothing(learner, client):
    before = (_count("sessions"), _count("attempts"))
    r = client.get("/api/practise/round").json()
    assert r["reason"] == "learn" and 0 < r["count"] == len(r["cards"]) <= 3
    assert all(c["type"] == "vocab" and c["learn"] for c in r["cards"])  # each shown before it is tested
    assert (_count("sessions"), _count("attempts")) == before  # opening Practise starts nothing


def test_a_round_reviews_due_and_missed_first(learner, client, catalog):
    wrong = _answer_words(client, catalog, 2, right=False)
    _answer_words(client, catalog, 3, right=True)
    r = client.get("/api/practise/round").json()
    keys = [c["item_key"] for c in r["cards"]]
    assert r["reason"] == "review" and len(keys) <= 5 and len(set(keys)) == len(keys)
    assert set(keys[:len(wrong)]) == set(wrong)  # the misses come before the familiar
    assert all(c["type"] in ("vocab", "form") and not c.get("learn") for c in r["cards"])
    # no answer key in what is shown: the right meaning sits among the options, unmarked
    assert not any(k in c for c in r["cards"] for k in ("answer", "correct"))


def test_a_round_with_nothing_due_is_extra_practice(learner, client, catalog):
    _answer_words(client, catalog, 3, right=True)
    r = client.get("/api/practise/round").json()
    assert r["reason"] == "extra" and r["count"] == 3


def test_the_first_answer_opens_the_round(learner, client, catalog):
    _answer_words(client, catalog, 3, right=False)
    r = client.get("/api/practise/round").json()
    shown = r["cards"] + [{"item_key": "nope/x", "type": "vocab"}, {"item_key": r["cards"][0]["item_key"], "type": "write"}]
    before = _count("sessions")
    s = client.post("/api/session", json={"kind": "round", "cards": shown}).json()
    assert _count("sessions") == before + 1
    assert s["cards"] == r["cards"]  # the same questions, unknown or wrong-kind ones dropped
    card = s["cards"][0]
    item = catalog.items[card["item_key"]][1]
    res = client.post("/api/attempt", json={"session_id": s["session_id"], "item_key": card["item_key"], "card": card,
                                            "response": _answer(card, item, True)}).json()
    assert res["correct"] is True


def test_show_answer_is_never_right(learner, client, catalog):
    _answer_words(client, catalog, 3, right=False)
    r = client.get("/api/practise/round").json()
    s = client.post("/api/session", json={"kind": "round", "cards": r["cards"]}).json()
    card = next(c for c in s["cards"] if c["type"] == "vocab")
    reveal = {"text": "", "revealed": True} if card["direction"] == "meaning_el_typed" else {"choice": "", "revealed": True}
    res = client.post("/api/attempt", json={"session_id": s["session_id"], "item_key": card["item_key"], "card": card,
                                            "response": reveal}).json()
    assert res["correct"] is False and res["answer"]


def test_a_retry_asks_exactly_the_misses(learner, client, catalog):
    wrong = _answer_words(client, catalog, 3, right=False)
    r = client.get("/api/practise/round", params={"keys": ",".join(wrong[:2] + ["nope/x"])}).json()
    assert r["reason"] == "retry" and [c["item_key"] for c in r["cards"]] == wrong[:2]


# ---------- milestone 3: Verbs ----------

def test_a_person_is_read_from_its_pronouns():
    from oknos import paradigms

    assert paradigms.person_of("εγώ") == "1sg"
    assert paradigms.person_of("αυτός / αυτή / αυτό") == "3sg"
    assert paradigms.person_of("αυτοί / αυτές / αυτά") == "3pl"
    assert paradigms.person_of("αυτός / αυτοί") is None  # two persons: not a row of a paradigm
    assert paradigms.person_of("ο Νίκος") is None
    assert paradigms.variants("μένουν(ε)") == {"μενουν", "μενουνε"}
    assert paradigms.spoken("μένουν(ε)") == "μένουν"


def test_a_column_counts_only_when_the_practice_forms_agree():
    from oknos import paradigms

    column = {"1sg": "μένω", "2sg": "μένεις", "3pl": "μένουν(ε)"}
    forms = [{"tense": "present", "person": "1sg", "answers": {"μενω"}},
             {"tense": "present", "person": "3pl", "answers": {"μενουνε"}},
             {"tense": "aorist", "person": "1sg", "answers": {"εμεινα"}}]
    assert paradigms.confirmed_tense(column, forms) == "present"
    assert paradigms.confirmed_tense(column, forms[2:]) is None  # nothing agrees: the table adds nothing
    wrong = [*forms, {"tense": "present", "person": "2sg", "answers": {"μενετε"}}]
    assert paradigms.confirmed_tense(column, wrong) is None  # one form against it: not trusted


def test_the_book_teaches_all_six_persons_of_eimai(full_catalog):
    from oknos import curriculum, greek, paradigms

    cur = curriculum.load_file(Path(__file__).resolve().parents[1] / "curricula" / "oknos-book.json")
    practice: dict[str, list[dict]] = {}
    for k, (p, i) in full_catalog.items.items():
        if type(i).__name__ == "FormItem" and i.cue and i.cue.lemma:
            practice.setdefault(i.cue.lemma, []).append(
                {"tense": i.cue.tense, "person": i.cue.person, "answers": {greek.fold(a) for a in next(iter(i.answer.values()))}})
    cells = paradigms.from_chapters(full_catalog, cur, practice)
    eimai = {c.person: c for c in cells if c.lemma == "είμαι" and c.tense == "present"}
    assert set(eimai) == {"1sg", "2sg", "3sg", "1pl", "2pl", "3pl"}
    assert eimai["2sg"].form == "είσαι" and eimai["2sg"].stage == "lesson-02" and eimai["2sg"].gloss["en"] == "you are"
    # every cell's form is one the book wrote in that table; none is made up
    for c in cells:
        ch = full_catalog.chapter(cur.id, c.stage)
        assert any(c.form in row for s in ch.sections for b in s.blocks if b.type == "table" for row in b.rows)


def test_the_verb_list_gives_a_paradigm_per_tense(learner, client):
    data = client.get("/api/verbs").json()
    for v in data["verbs"]:
        assert set(v["paradigm"]) == set(v["tenses"])
        for rows in v["paradigm"].values():
            assert [r["person"] for r in rows] == sorted((r["person"] for r in rows), key=["1sg", "2sg", "3sg", "1pl", "2pl", "3pl"].index)
            for r in rows:
                assert r["status"] in ("learned", "learning", "new", "reference", "locked")
                assert (r["status"] == "locked") == (not r["open"])
                assert not r["keys"] or r["open"]  # only open cards are ever practised


# ---------- milestone 4: Words ----------

def test_a_word_opens_with_both_meanings_and_its_lesson(learner, client):
    words = client.get("/api/words").json()
    assert "current" in words
    w = next(x for x in words["words"] if x["stage"])
    d = client.get("/api/word", params={"key": w["key"]}).json()
    assert d["el"] == w["el"] and d["stage"]["id"] == w["stage"] and d["status"] == "new"
    assert d["en"] or d["tr"]
    assert set(d) >= {"example", "picture", "say", "meaning"}
    assert client.get("/api/word", params={"key": "nope/x"}).status_code == 404
    form = next(k for k, (p, i) in __import__("oknos.packs", fromlist=["x"]).load_all().items.items()
                if type(i).__name__ == "FormItem")
    assert client.get("/api/word", params={"key": form}).status_code == 404  # a verb form is not a word


def test_a_word_example_is_one_the_content_has(open_book, client):
    from oknos import packs

    cat = packs.load_all()
    key = next(k for k, (p, i) in cat.items.items() if type(i).__name__ == "VocabItem" and i.el == "ο/η γιατρός")
    ex = client.get("/api/word", params={"key": key}).json()["example"]
    lines = {line["el"] for _, ch in cat.chapters.values() for line in ch.greek_lines()}
    item = cat.items[key][1]
    assert ex and (ex["el"] in lines or (item.example and ex["el"] == item.example.el))


# ---------- milestone 5: Progress ----------

def test_a_week_adds_up_from_its_days(learner, client, catalog):
    _answer_words(client, catalog, 3, right=True)
    _answer_words(client, catalog, 2, right=False)
    p = client.get("/api/progress").json()
    week = p["weeks"][-1]
    days = [d for d in p["days"] if d["date"] >= week["start"]]
    assert len(days) <= 7 and sum(d["answers"] for d in days) == week["answers"]
    checked, right = sum(d["checked"] for d in days), sum(d["right"] for d in days)
    assert checked == week["checked"] and round(right / checked, 3) == week["accuracy"]  # right % = right / checked


def test_a_reading_day_is_a_day_without_answers(open_book, client):
    client.post("/api/chapters/intro/progress", json={"finished": True})
    today = client.get("/api/progress").json()["days"][-1]
    assert today["read"] is True and today["answers"] == 0 and today["checked"] == 0  # "reading only", no dash-as-zero


def test_progress_explores_days_with_buttons():
    js = APP_JS.read_text(encoding="utf-8")
    prog = js.split("async function renderProgress", 1)[1].split("\n}\n", 1)[0]
    assert 'class: `pg-day' in prog and '"aria-pressed"' in prog and "pg_day_read_only" in prog and "pg_day_future" in prog
    assert "rightPct" in js and "d.checked ? Math.round((100 * d.right) / d.checked) : null" in js
