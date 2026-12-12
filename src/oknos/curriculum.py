"""Progression along a curriculum (docs/SPEC.md §5.4, phase 5b).

A curriculum is an ordered list of stages: a book's lessons, or the open course for a learner
without a book. Every item belongs to one stage. The daily session serves only items of stages
the learner has reached, the current stage first, so nothing hard comes before the simple
things it builds on.

Where an item belongs, in order of precedence:
  1. a topic tag `stage:<stage id>` (what the coach writes);
  2. the earlier of: the stage whose chapter lists it (in a words or check block), and the first
     stage whose `include` rules match it. A chapter may bring an item forward, never push it to
     a later lesson than the book's own placement (unit tags, packs, items, verb lemma and
     tense, grammar tags, part of speech, type, level, topics);
  3. a level pool: an otherwise unplaced item of level A1 opens at the pool's `from_stage`;
  4. nowhere: it is never served in a daily session (it can still be practised on purpose).

Items of another curriculum's book (a pack whose chapters are all for a different curriculum, such
as the open book under a private book's curriculum) support this one instead: a word this
curriculum's own packs already have is not served twice, and the rest are extras, at the stage
`follows` maps their `stage:` tag to, or else in a level pool. They never count towards a stage.

A stage is done when MASTERY of its words and verb forms are learned (answered right the last
time they came up), or when the learner passed its stage check. Long-term memory is the review
schedule's job: learned items keep coming back at growing intervals in later stages, and an item
with an interval of SECURE_DAYS or more is shown as "secure". A review
stage is done when the stages it reviews are secure together. The current stage is the first
one not done. A stage with no words or forms of its own is done as soon as it is reached.

Teach before testing (phase 5c): a stage that has a chapter is "taught" once the learner has
finished reading it. Until then its new items stay out of daily sessions; reviews never wait.
A stage without a chapter counts as taught.
"""

from __future__ import annotations

import json
import logging
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError, model_validator

from oknos import coachfiles, db, greek, paths, scheduler
from oknos.packs import Catalog, FormItem, Item, VocabItem

log = logging.getLogger("oknos.curriculum")

CURRICULA_DIR = paths.REPO_ROOT / "curricula"
SECURE_DAYS = 6
MASTERY = 0.8
CHECK_PASS = 0.8
CHECK_SIZE = 20
LEVEL_RANK = {"A1": 0, "A2": 1, "B1": 2, "B2": 3}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Words(Strict):
    en: str
    tr: str | None = None
    el: str | None = None


class Rule(Strict):
    """Matches an item when every constraint given is met (an empty rule matches nothing)."""

    units: list[str] = []      # the item has topic "unit:<id>"
    packs: list[str] = []
    items: list[str] = []      # full item keys
    lemmas: list[str] = []     # form items: cue lemma
    tenses: list[str] = []     # form items: cue tense
    persons: list[str] = []    # form items: cue person
    grammar: list[str] = []    # form items: a grammar tag starting with one of these
    pos: list[str] = []        # vocab items: part of speech
    types: list[str] = []
    levels: list[str] = []
    topics: list[str] = []     # any of these topics

    def matches(self, key: str, pack_id: str, item) -> bool:
        if not any((self.units, self.packs, self.items, self.lemmas, self.tenses, self.persons,
                    self.grammar, self.pos, self.types, self.levels, self.topics)):
            return False
        if self.items and key not in self.items:
            return False
        if self.packs and pack_id not in self.packs:
            return False
        if self.units and not any(f"unit:{u}" in item.topics for u in self.units):
            return False
        if self.types and item.type not in self.types:
            return False
        if self.levels and item.level not in self.levels:
            return False
        if self.topics and not any(t in item.topics for t in self.topics):
            return False
        if self.pos and not (isinstance(item, VocabItem) and item.pos in self.pos):
            return False
        if self.lemmas or self.tenses or self.persons or self.grammar:
            if not isinstance(item, FormItem):
                return False
            cue = item.cue
            if self.lemmas and not (cue and cue.lemma in self.lemmas):
                return False
            if self.tenses and not (cue and cue.tense in self.tenses):
                return False
            if self.persons and not (cue and cue.person in self.persons):
                return False
            if self.grammar and not any(g.startswith(p) for g in item.grammar for p in self.grammar):
                return False
        return True


class Stage(Strict):
    id: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]*$")
    title: Words
    theme: Words | None = None
    level: Literal["A1", "A2", "B1", "B2"]
    unit: str | None = None          # the book unit it follows, if any
    review_of: list[str] = []        # a review stage: the stages it consolidates
    include: list[Rule] = []
    can_do: list[Words] = []         # what the learner can do after it, in plain words
    # an optional stage (a short history chapter after a lesson): it never blocks the next stage;
    # its items join practice once the learner has passed it, its chapter read first as usual
    optional: bool = False


class Pool(Strict):
    level: Literal["A1", "A2", "B1", "B2"]
    from_stage: str


class Curriculum(Strict):
    id: str
    title: Words
    source: str
    for_pack: str | None = None      # a book curriculum applies when this (private) pack is loaded
    stages: list[Stage] = Field(min_length=1)
    pools: list[Pool] = []
    # another curriculum's stages -> this one's: where that curriculum's book items go as extras
    # here ({"open-a1-b1": {"shopping": "lesson-11"}}); unmapped ones go to the level pools
    follows: dict[str, dict[str, str]] = {}
    # earlier ids of this curriculum (the maintainer's private book became the open Oknos book):
    # a curriculum file with such an id is ignored, and the learner's reads, checks and chapter
    # flags under it move here (src/oknos/moves.py)
    formerly: list[str] = []
    # the curriculum this one continues (oknos-b1 after the Oknos book): never the default course,
    # it is chosen when the one before is finished, or in Settings
    after: str | None = None

    @model_validator(mode="after")
    def _consistent(self) -> "Curriculum":
        ids = [s.id for s in self.stages]
        if len(set(ids)) != len(ids):
            raise ValueError("two stages have the same id")
        for s in self.stages:
            bad = [r for r in s.review_of if r not in ids or ids.index(r) >= ids.index(s.id)]
            if bad:
                raise ValueError(f"stage {s.id} reviews {bad}, which are not earlier stages")
        for p in self.pools:
            if p.from_stage not in ids:
                raise ValueError(f"pool {p.level} opens at unknown stage {p.from_stage}")
        for other, mapping in self.follows.items():
            bad = sorted(v for v in mapping.values() if v not in ids)
            if bad:
                raise ValueError(f"follows.{other} maps to unknown stage(s) {', '.join(bad)}")
        return self

    def index(self, stage_id: str) -> int:
        return next(i for i, s in enumerate(self.stages) if s.id == stage_id)


_adapter = TypeAdapter(Curriculum)


def load_file(path: Path) -> Curriculum:
    return _adapter.validate_python(json.loads(path.read_text(encoding="utf-8-sig")))


def available(catalog: Catalog) -> dict[str, Curriculum]:
    """Tracked curricula in curricula/, and a book's own in its pack folder (curriculum.json)."""
    files = sorted(CURRICULA_DIR.glob("*.json")) if CURRICULA_DIR.is_dir() else []
    files += [p.path / "curriculum.json" for p in catalog.packs if (p.path / "curriculum.json").is_file()]
    out: dict[str, Curriculum] = {}
    for f in files:
        try:
            c = load_file(f)
        except (json.JSONDecodeError, ValidationError, OSError) as e:
            log.warning("curriculum %s skipped: %s", f, e.__class__.__name__)
            continue
        out[c.id] = c
    gone = {old for c in out.values() for old in c.formerly if old != c.id}
    return {k: c for k, c in out.items() if k not in gone}


def renames(catalog: Catalog) -> dict[str, str]:
    """old curriculum id -> the curriculum that took it over (`formerly`)."""
    return {old: c.id for c in available(catalog).values() for old in c.formerly if old != c.id}


def _profile() -> dict:
    try:
        data = coachfiles.read_json(paths.profile_path())
        return data if isinstance(data, dict) else {}
    except (FileNotFoundError, ValueError, OSError):
        return {}


def active(catalog: Catalog) -> Curriculum | None:
    """profile.curriculum if it names one (or names one another took over); else a book's curriculum
    whose pack is loaded, a learner's own private book first, then the Oknos book; else the open one."""
    found = available(catalog)
    wanted = _profile().get("curriculum")
    if wanted == "off":  # an advanced learner who wants every pack open; the level still limits it
        return None
    if wanted in found:
        return found[wanted]
    moved = next((c for c in found.values() if wanted in c.formerly), None)
    if moved is not None:
        return moved
    loaded = {p.id: p for p in catalog.packs}
    # a learner's own (private) book comes before the open Oknos book that every clone has
    book = sorted((c for c in found.values() if c.for_pack and c.for_pack in loaded and not c.after),
                  key=lambda c: loaded[c.for_pack].manifest.visibility == "open")
    if book:
        return book[0]
    open_ = [c for c in found.values() if not c.for_pack]
    return open_[0] if open_ else None


# ---------- assignment ----------

_cache: dict[tuple, tuple[dict[str, int | None], set[str]]] = {}


def assignment(cur: Curriculum, catalog: Catalog) -> dict[str, int | None]:
    """item_key -> stage index (None: not placed; never in a daily session)."""
    return placed(cur, catalog)[0]


def placed(cur: Curriculum, catalog: Catalog) -> tuple[dict[str, int | None], set[str]]:
    """(item_key -> stage index, the keys placed only by a level pool). Pool items are extra
    material once their stage is reached; they never count towards a stage being done."""
    key = (cur.id, id(catalog), len(catalog.items))
    if key in _cache:
        return _cache[key]
    pooled: set[str] = set()
    ids = {s.id: i for i, s in enumerate(cur.stages)}
    pools = {p.level: ids[p.from_stage] for p in cur.pools}
    by_chapter: dict[str, int] = {}
    for i, s in enumerate(cur.stages):
        ch = catalog.chapter(cur.id, s.id)
        # a review stage's chapter revises earlier words: it must not move them out of their lessons
        if ch is not None and not s.review_of:
            for k in ch.word_keys() + ch.check_keys():
                by_chapter.setdefault(k, i)
    foreign = foreign_packs(cur, catalog)
    own_words = {greek.fold(item.el) for pack, item in catalog.items.values()
                 if pack.id not in foreign and isinstance(item, VocabItem)}
    out: dict[str, int | None] = {}
    for k, (pack, item) in catalog.items.items():
        if pack.manifest.mock_only:  # an official paper's items belong to its mocks, not to a lesson
            out[k] = None
            continue
        if pack.id in foreign:
            out[k] = _supporting(item, cur, ids, pools, foreign[pack.id], own_words)
            if out[k] is not None:
                pooled.add(k)
            continue
        idx = None
        for t in item.topics:
            if t.startswith("stage:") and t[6:] in ids:
                idx = ids[t[6:]]
                break
        if idx is None:
            ruled = next((i for i, s in enumerate(cur.stages) if any(r.matches(k, pack.id, item) for r in s.include)), None)
            chapter = by_chapter.get(k)
            # a chapter may bring a word forward, never push it later: an earlier lesson may already use it
            idx = min((i for i in (chapter, ruled) if i is not None), default=None)
        if idx is None:
            idx = pools.get(item.level)
            if idx is not None:
                pooled.add(k)
        out[k] = idx
    if len(_cache) > 8:
        _cache.clear()
    _cache[key] = (out, pooled)
    return out, pooled


def foreign_packs(cur: Curriculum, catalog: Catalog) -> dict[str, str]:
    """pack id -> the other curriculum, for packs whose chapters are all written for another one
    (the open book under a private book's curriculum, or that book under the open one)."""
    out: dict[str, str] = {}
    for pack in catalog.packs:
        curricula = {ch.curriculum for ch in pack.chapters.values()}
        if curricula and cur.id not in curricula:
            out[pack.id] = sorted(curricula)[0]
    return out


def _supporting(item: Item, cur: Curriculum, ids: dict[str, int], pools: dict[str, int], other: str,
                own_words: set[str]) -> int | None:
    """Where an item of another curriculum's book goes in this one: nowhere if it is a word this
    curriculum already teaches, else the stage `follows` maps its stage to, else its level pool."""
    if isinstance(item, VocabItem) and greek.fold(item.el) in own_words:
        return None
    stage = next((t[6:] for t in item.topics if t.startswith("stage:")), None)
    mapped = cur.follows.get(other, {}).get(stage) if stage else None
    if mapped is not None:
        return ids[mapped]
    return pools.get(item.level)


def core(item: Item) -> bool:
    """Words and verb forms: what a stage's mastery is measured on."""
    return isinstance(item, (VocabItem, FormItem))


@dataclass
class Progress:
    curriculum: Curriculum
    current: int
    stages: list[dict] = field(default_factory=list)
    assigned: dict[str, int | None] = field(default_factory=dict)
    pooled: set[str] = field(default_factory=set)
    taught: set[int] = field(default_factory=set)   # stage indexes whose chapter is read, or that have none

    def unlocked(self, key: str) -> bool:
        idx = self.assigned.get(key)
        return idx is not None and idx <= self.current

    def stage_of(self, key: str) -> int | None:
        return self.assigned.get(key)

    def introducible(self, key: str) -> bool:
        """May a daily session show this item for the first time? Its stage is reached and taught."""
        idx = self.assigned.get(key)
        return idx is not None and idx <= self.current and idx in self.taught


def chapter_reads(conn: sqlite3.Connection, cur_id: str) -> dict[str, sqlite3.Row]:
    try:
        return {r["stage"]: r for r in conn.execute("SELECT * FROM chapter_reads WHERE curriculum=?", (cur_id,))}
    except sqlite3.OperationalError:
        return {}


def mark_read(conn: sqlite3.Connection, cur_id: str, stage: str, version: int, section: int | None = None,
              finished: bool = False) -> dict:
    """Record that a chapter was opened, a section of it seen, or the whole of it finished."""
    row = conn.execute("SELECT * FROM chapter_reads WHERE curriculum=? AND stage=?", (cur_id, stage)).fetchone()
    seen = json.loads(row["sections_json"]) if row else []
    if section is not None and section not in seen:
        seen.append(section)
    with conn:
        if row is None:
            conn.execute("INSERT INTO chapter_reads(curriculum, stage, chapter_version, opened_at, finished_at, sections_json) "
                         "VALUES (?, ?, ?, ?, ?, ?)", (cur_id, stage, version, db.now(), db.now() if finished else None,
                                                       json.dumps(seen)))
        else:
            conn.execute("UPDATE chapter_reads SET sections_json=?, chapter_version=?, "
                         "finished_at=COALESCE(finished_at, ?) WHERE curriculum=? AND stage=?",
                         (json.dumps(seen), version, db.now() if finished else None, cur_id, stage))
    row = conn.execute("SELECT * FROM chapter_reads WHERE curriculum=? AND stage=?", (cur_id, stage)).fetchone()
    return {"stage": stage, "opened_at": row["opened_at"], "finished_at": row["finished_at"], "sections": seen}


def passed_checks(conn: sqlite3.Connection, cur_id: str) -> set[str]:
    try:
        return {r[0] for r in conn.execute("SELECT stage FROM stage_checks WHERE curriculum=? AND passed=1", (cur_id,))}
    except sqlite3.OperationalError:
        return set()


def progress(conn: sqlite3.Connection, catalog: Catalog, cur: Curriculum | None = None,
             record: bool = False) -> Progress | None:
    """Where the learner is. With record=True (the session builder), a stage that has just been
    mastered is written down, so it stays done: a later mistake brings its items back as reviews,
    it does not send the learner back a lesson."""
    cur = cur or active(catalog)
    if cur is None:
        return None
    assigned, pooled = placed(cur, catalog)
    states = scheduler.all_states(conn)
    seen = {r[0] for r in conn.execute("SELECT DISTINCT item_key FROM attempts")}
    passed = passed_checks(conn, cur.id)
    reads = chapter_reads(conn, cur.id)
    taught: set[int] = set()
    per: list[dict] = [{"core": [], "other": 0, "pool": 0} for _ in cur.stages]
    for k, idx in assigned.items():
        if idx is None:
            continue
        if k in pooled:
            per[idx]["pool"] += 1
            continue
        item = catalog.items[k][1]
        if item.status != "ok":
            continue
        if core(item):
            per[idx]["core"].append(k)
        else:
            per[idx]["other"] += 1
    stages = []
    current = None
    for i, s in enumerate(cur.stages):
        keys = list(per[i]["core"])
        if s.review_of:
            for r in s.review_of:
                keys += per[cur.index(r)]["core"]
        learned = sum(1 for k in keys if k in states and states[k].reps >= 1)
        secure = sum(1 for k in keys if k in states and states[k].interval_days >= SECURE_DAYS)
        tried = sum(1 for k in keys if k in seen)
        share = learned / len(keys) if keys else 1.0
        mastered_now = bool(keys) and share >= MASTERY
        done = s.id in passed or mastered_now or not keys
        if record and mastered_now and s.id not in passed and current is None:
            try:
                with conn:
                    conn.execute("INSERT INTO stage_checks(curriculum, stage, session_id, started_at, finished_at, score, passed) "
                                 "VALUES (?, ?, NULL, ?, ?, ?, 1)", (cur.id, s.id, db.now(), db.now(), round(share, 3)))
                passed.add(s.id)
            except sqlite3.OperationalError:
                pass
        ch = catalog.chapter(cur.id, s.id)
        read = reads.get(s.id)
        # a passed "test me" check also counts: the learner showed they know it without reading
        if ch is None or (read is not None and read["finished_at"]) or s.id in passed:
            taught.add(i)
        chapter = None if ch is None else {
            "minutes": ch.minutes, "title": ch.title.model_dump(), "read": bool(read and read["finished_at"]),
            "opened": read is not None, "sections": len(ch.sections),
            "sections_seen": len(json.loads(read["sections_json"])) if read else 0}
        stages.append({"id": s.id, "order": i, "chapter": chapter, "title": s.title.model_dump(), "theme": s.theme.model_dump() if s.theme else None,
                       "level": s.level, "unit": s.unit, "review": bool(s.review_of),
                       "words": sum(1 for k in per[i]["core"] if isinstance(catalog.items[k][1], VocabItem)),
                       "forms": sum(1 for k in per[i]["core"] if isinstance(catalog.items[k][1], FormItem)),
                       "tasks": per[i]["other"], "extra_from_pool": per[i]["pool"], "core": len(keys), "learned": learned, "secure": secure, "tried": tried,
                       "share": round(share, 3), "passed_check": s.id in passed, "mastered": done,
                       "can_do": [c.model_dump() for c in s.can_do]})
        if current is None and not done and not s.optional:
            current = i
    if current is None:
        current = len(cur.stages) - 1
    for st, s in zip(stages, cur.stages):
        st["optional"] = s.optional
        if s.optional:  # never "current": done when mastered, else open once reached
            st["state"] = "done" if st["mastered"] else "optional" if st["order"] < current else "locked"
        else:
            st["state"] = "done" if st["order"] < current else "current" if st["order"] == current else "locked"
    # a stage reached but not yet mastered stays "current"; earlier stages may be mastered ahead of time
    return Progress(curriculum=cur, current=current, stages=stages, assigned=assigned, pooled=pooled, taught=taught)


def summary(conn: sqlite3.Connection, catalog: Catalog, cur: Curriculum | None = None) -> dict | None:
    """The Book screen's view of a course: the active one, or with `cur` any other, read-only (the
    course navigator, 2026-12-12). Nothing is written either way: record=False."""
    p = progress(conn, catalog, cur=cur)
    if p is None:
        return None
    here = p.stages[p.current]
    act = active(catalog)
    return {"curriculum": p.curriculum.id, "title": p.curriculum.title.model_dump(), "current": here,
            "active": act is not None and act.id == p.curriculum.id,
            "stages_done": p.current, "stages_total": len(p.stages), "stages": p.stages,
            "secure_days": SECURE_DAYS, "mastery": MASTERY, "next_course": next_course(p, catalog),
            "courses": course_chain(p.curriculum, catalog)}


def usable(catalog: Catalog) -> dict[str, Curriculum]:
    """The curricula a learner can study here: the open ones, and a book's whose pack is loaded."""
    loaded = {pk.id for pk in catalog.packs}
    return {k: c for k, c in available(catalog).items() if not c.for_pack or c.for_pack in loaded}


def catalogue(catalog: Catalog) -> dict:
    """Every course a learner can study here, for the Book and Podcast navigator (2026-12-12): each chain
    of courses linked by `after` in order (the Oknos book, Oknos B1, Oknos B2), a book's chain before a
    course without a pack (the shorter open course). Read-only: listing a course never makes it active."""
    found = usable(catalog)
    act = active(catalog)
    roots = sorted((c for c in found.values() if c.after not in found),
                   key=lambda c: (c.for_pack is None, act is None or c.id != act.id, c.id))
    order: list[Curriculum] = []
    for root in roots:
        c: Curriculum | None = root
        while c is not None and c.id not in {x.id for x in order}:
            order.append(c)
            c = next((n for n in sorted(found.values(), key=lambda n: n.id) if n.after == c.id), None)
    order += [c for c in sorted(found.values(), key=lambda c: c.id) if c not in order]  # an `after` loop
    out = []
    for c in order:
        levels: list[str] = []
        for s in c.stages:
            if s.level not in levels:
                levels.append(s.level)
        out.append({"id": c.id, "title": c.title.model_dump(), "after": c.after, "levels": levels,
                    "stages": len(c.stages), "optional": sum(1 for s in c.stages if s.optional),
                    "active": act is not None and c.id == act.id})
    return {"active": act.id if act else None, "courses": out}


def course_chain(cur: Curriculum, catalog: Catalog) -> list[dict]:
    """The courses linked by `after` around this one (the Oknos book, Oknos B1, Oknos B2), first to last,
    each whose pack is here: the Book screen's course picker, which switches back as well as forward.
    Switching changes only profile.curriculum; answers are per item and reads per curriculum, so none is lost."""
    found = usable(catalog)
    found[cur.id] = cur
    chain = [cur]
    seen = {cur.id}
    act = active(catalog)
    while chain[0].after in found and chain[0].after not in seen:
        chain.insert(0, found[chain[0].after])
        seen.add(chain[0].id)
    while True:
        nxt = next((c for c in sorted(found.values(), key=lambda c: c.id)
                    if c.after == chain[-1].id and c.id not in seen), None)
        if nxt is None:
            break
        chain.append(nxt)
        seen.add(nxt.id)
    return [{"id": c.id, "title": c.title.model_dump(), "active": act is not None and c.id == act.id} for c in chain]


def next_course(p: "Progress", catalog: Catalog) -> dict | None:
    """The course that continues this one (oknos-b1 after the Oknos book), if its pack is here;
    `ready` once every stage of this one is done, when the Book screen offers it first."""
    loaded = {pk.id for pk in catalog.packs}
    nxt = next((c for c in available(catalog).values()
                if c.after == p.curriculum.id and (not c.for_pack or c.for_pack in loaded)), None)
    if nxt is None:
        return None
    return {"id": nxt.id, "title": nxt.title.model_dump(), "ready": all(s["mastered"] for s in p.stages)}


def next_action(p: "Progress | None", today_state: str, due_reviews: int) -> dict:
    """The one thing the home screen offers first (phase 5c).

    read: the current stage has a chapter not read yet (reading comes before anything new);
    daily: otherwise, the daily session (reviews and the current stage's new items).
    `then` is the quieter second option."""
    if p is not None:
        st = p.stages[p.current]
        if st["chapter"] and not st["chapter"]["read"]:
            return {"kind": "read", "stage": st["id"], "title": st["title"], "minutes": st["chapter"]["minutes"],
                    "opened": st["chapter"]["opened"],
                    "then": "daily" if due_reviews and today_state != "done" else None}
        if st["chapter"]:
            return {"kind": "daily", "stage": st["id"], "title": st["title"], "share": st["share"],
                    "then": "practise_stage"}
    return {"kind": "daily", "stage": None, "then": None}


# ---------- stage checks: "I know this lesson, test me" ----------

def start_check(conn: sqlite3.Connection, catalog: Catalog, stage_id: str, ui_lang: str) -> dict:
    """A practice session of up to CHECK_SIZE items of one stage. Passing marks the stage done."""
    from oknos import session

    p = progress(conn, catalog)
    if p is None or stage_id not in [s.id for s in p.curriculum.stages]:
        raise ValueError(f"unknown stage {stage_id}")
    idx = p.curriculum.index(stage_id)
    if idx > p.current + 1:
        raise ValueError("a check is open for the current stage and the one after it")
    keys = [k for k, i in p.assigned.items() if i == idx and k not in p.pooled and catalog.items[k][1].status == "ok"
            and catalog.items[k][1].type not in ("write", "speak")]
    keys.sort(key=lambda k: (not core(catalog.items[k][1]), k))
    if not keys:
        raise ValueError("this stage has nothing to check")
    step = max(1, len(keys) // CHECK_SIZE)
    picked = keys[::step][:CHECK_SIZE]
    out = session.practice(conn, catalog, ui_lang, picked)
    with conn:
        conn.execute("UPDATE sessions SET kind='check' WHERE id=?", (out["session_id"],))
        conn.execute("INSERT INTO stage_checks(curriculum, stage, session_id, started_at) VALUES (?, ?, ?, ?)",
                     (p.curriculum.id, stage_id, out["session_id"], db.now()))
    out["kind"] = "check"
    out["stage"] = stage_id
    return out


def finish_check(conn: sqlite3.Connection, session_id: int) -> dict | None:
    row = conn.execute("SELECT * FROM stage_checks WHERE session_id=?", (session_id,)).fetchone()
    if row is None:
        return None
    planned = json.loads(conn.execute("SELECT plan_json FROM sessions WHERE id=?", (session_id,)).fetchone()[0] or "[]")
    scores = [r["score"] or 0.0 for r in conn.execute(
        "SELECT score FROM attempts WHERE session_id=? AND correct IS NOT NULL", (session_id,))]
    score = sum(scores) / len(planned) if planned else 0.0  # an unanswered item counts as wrong
    passed = len(scores) == len(planned) and score >= CHECK_PASS
    with conn:
        conn.execute("UPDATE stage_checks SET finished_at=?, score=?, passed=? WHERE session_id=?",
                     (db.now(), round(score, 3), int(passed), session_id))
    return {"stage": row["stage"], "score": round(score, 3), "passed": passed, "needed": CHECK_PASS,
            "answered": len(scores), "of": len(planned)}


def json_schema() -> dict:
    return _adapter.json_schema()
