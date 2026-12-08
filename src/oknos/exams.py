"""Exam blueprints: tracked facts about a public exam (docs/SPEC.md §1, §4.5).

A blueprint is `exams/<id>.json`: units with points and minutes, the tasks in each unit
with the item types that train them, the official pass rule, exam technique, source links
and the pages the `watch` skill checks. Adding an exam needs no code change.

A blueprint of `"kind": "level"` is a level test of the book (docs/design/EXAM-AND-LEVEL-TESTS.md):
a shorter test in the real exam's format, run by the mock engine, closing a stage of the
curriculum. Its tasks may `accept` the real exam's task tags, so a level test's answers also
count for the exam's readiness. `load_blueprints()` gives the real exams only; the levels come
with `load_blueprints(levels=True)`, `level_blueprints()` and `find()`.
"""

from __future__ import annotations

import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError, model_validator

from oknos import paths

log = logging.getLogger("oknos.exams")

EXAMS_DIR = paths.REPO_ROOT / "exams"
NOT_BLUEPRINTS = {"watch-sources.json"}
LEVELS = ("A1", "A2", "B1", "B2")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Text(Strict):
    el: str | None = None
    en: str
    tr: str | None = None


class Lines(Strict):
    en: list[str]
    tr: list[str] = []


class TaskSpec(Strict):
    id: str
    title: Text
    types: list[str] = Field(min_length=1)       # item types that train this task (SPEC §1.5)
    questions: int | None = None                 # scored questions in the real paper
    points: float = Field(gt=0)
    points_verified: bool = True                 # false where the official split is not published
    words: list[int] | None = None               # writing: [min, max]
    # A level test's task may take items tagged with a real exam's task of the same format
    # (the A2 test's notices are a2ltr.reading.notices_tf), so they count for that exam too.
    accepts: list[str] = []

    def takes(self, tag: str | None) -> bool:
        return bool(tag) and (tag == self.id or tag in self.accepts)


class UnitSpec(Strict):
    id: str
    skill: Literal["history", "listening", "reading", "writing", "speaking", "grammar"]  # grammar: B2's use of language
    title: Text
    points: float = Field(gt=0)
    minutes: int = Field(gt=0)
    marked_by: Literal["app", "coach"]
    tasks: list[TaskSpec] = Field(min_length=1)
    technique: Lines
    note: Text | None = None

    @model_validator(mode="after")
    def _points_add_up(self) -> "UnitSpec":
        total = round(sum(t.points for t in self.tasks), 4)
        if abs(total - self.points) > 1e-6:
            raise ValueError(f"unit {self.id}: task points add up to {total}, not {self.points}")
        return self


class PassRule(Strict):
    min_total: float | None = None      # the whole exam must reach this many points
    unit_min_share: float = Field(gt=0, le=1)  # a unit "passes" at this share of its points
    units_needed: int = Field(ge=1)     # how many units must pass
    text: Text


class Source(Strict):
    url: str
    what: str
    checked: str


class WatchSpec(Strict):
    what: str
    what_tr: str | None = None
    urls: list[str] = Field(min_length=1)
    look_for: str


class Match(Strict):
    grammar: list[str] = []      # prefixes of form items' grammar tags
    topics: list[str] = []
    exam_tasks: list[str] = []


class Beyond(Strict):
    """Something the higher level adds over the lower one (B1 over A2), for coverage and the plan."""

    id: str
    area: Literal["grammar", "linking", "vocabulary", "text", "task_type", "spelling"]
    title: Text
    match: Match = Match()


class Blueprint(Strict):
    id: str
    kind: Literal["exam", "level"] = "exam"
    title: Text
    short: str                              # "B1", "A2+"
    level: Literal["A1", "A2", "B1", "B2"]
    task_prefix: str                        # exam_task ids start with "<task_prefix>."
    checked_at: str
    total_points: float
    hours_estimate: list[int] | None = Field(default=None, min_length=2, max_length=2)  # ΚΕΓ hours, cumulative
    pass_rule: PassRule
    units: list[UnitSpec] = Field(min_length=1)
    sessions_note: Text | None = None
    sources: list[Source] = []
    watch: WatchSpec | None = None
    # what this level adds over the one below: B1's file names it beyond_a2, B2's beyond_b1; both
    # are read into beyond_a2, the one name the report, the plan and readiness use
    beyond_a2: list[Beyond] = []
    beyond_b1: list[Beyond] = []
    # a level test only: the curriculum stage it closes, and the real exam whose rule its result also shows
    after_stage: str | None = None
    # the stage it closes in a course whose stages differ ({"oknos-b1": "b1-13"}: the B1 test closes
    # the Oknos B1 course too); any other course uses after_stage (stage_in)
    after_stages: dict[str, str] = {}
    exam: str | None = None
    note: Text | None = None

    @model_validator(mode="after")
    def _consistent(self) -> "Blueprint":
        if self.beyond_b1:
            self.beyond_a2, self.beyond_b1 = self.beyond_a2 + self.beyond_b1, []
        if self.kind == "exam" and (self.watch is None or self.hours_estimate is None):
            raise ValueError("an exam blueprint needs watch and hours_estimate")
        if self.kind == "level" and not self.after_stage:
            raise ValueError("a level blueprint needs after_stage (the curriculum stage it closes)")
        total = round(sum(u.points for u in self.units), 4)
        if abs(total - self.total_points) > 1e-6:
            raise ValueError(f"units add up to {total} points, not total_points {self.total_points}")
        if self.pass_rule.units_needed > len(self.units):
            raise ValueError("pass_rule.units_needed is more than the number of units")
        seen = set()
        for u in self.units:
            for t in u.tasks:
                if not t.id.startswith(f"{self.task_prefix}.{u.id}."):
                    raise ValueError(f"task id {t.id} must start with '{self.task_prefix}.{u.id}.'")
                if t.id in seen:
                    raise ValueError(f"task id {t.id} is used twice")
                seen.add(t.id)
        return self

    # ---------- lookups ----------

    def unit(self, unit_id: str) -> UnitSpec | None:
        return next((u for u in self.units if u.id == unit_id), None)

    def task(self, task_id: str) -> tuple[UnitSpec, TaskSpec] | None:
        for u in self.units:
            for t in u.tasks:
                if t.id == task_id:
                    return u, t
        return None

    def task_ids(self) -> set[str]:
        return {t.id for u in self.units for t in u.tasks}

    def task_for_tag(self, tag: str | None, unit: UnitSpec | None = None) -> TaskSpec | None:
        """The task (of this unit, or of any unit) that takes an item with this exam_task."""
        for u in [unit] if unit else self.units:
            for t in u.tasks:
                if t.takes(tag):
                    return t
        return None

    def pass_line(self, unit: UnitSpec) -> float:
        return round(unit.points * self.pass_rule.unit_min_share, 4)

    def stage_in(self, curriculum_id: str | None) -> str | None:
        """The curriculum stage this level test closes in that course."""
        return self.after_stages.get(curriculum_id or "", self.after_stage)


def passes(bp: Blueprint, unit_points: dict[str, float]) -> bool:
    """Apply the exam's real pass rule to points per unit (every unit must be given)."""
    rule = bp.pass_rule
    passed = sum(1 for u in bp.units if unit_points[u.id] >= bp.pass_line(u) - 1e-9)
    if passed < rule.units_needed:
        return False
    if rule.min_total is not None and sum(unit_points[u.id] for u in bp.units) < rule.min_total - 1e-9:
        return False
    return True


_adapter = TypeAdapter(Blueprint)


def blueprint_files(folder: Path | None = None) -> list[Path]:
    folder = folder or EXAMS_DIR
    return sorted(p for p in folder.glob("*.json") if p.name not in NOT_BLUEPRINTS)


def load_file(path: Path) -> Blueprint:
    return _adapter.validate_python(json.loads(path.read_text(encoding="utf-8-sig")))


@lru_cache(maxsize=4)
def _load_cached(folder: str, stamp: tuple) -> dict[str, Blueprint]:
    out: dict[str, Blueprint] = {}
    for path in blueprint_files(Path(folder)):
        try:
            bp = load_file(path)
        except (json.JSONDecodeError, ValidationError) as e:
            log.warning("blueprint %s skipped: %s", path.name, e)
            continue
        out[bp.id] = bp
    return out


def load_blueprints(folder: Path | None = None, levels: bool = False) -> dict[str, Blueprint]:
    """Every valid exam blueprint by id (a broken file is logged and skipped); with levels=True,
    the book's level tests too."""
    folder = folder or EXAMS_DIR
    stamp = tuple((p.name, p.stat().st_mtime_ns) for p in blueprint_files(folder))
    every = _load_cached(str(folder), stamp)
    return dict(every) if levels else {k: v for k, v in every.items() if v.kind == "exam"}


# An exam above the two the app tracks side by side (A2 + history and B1): counted, shown on the Exam
# screen and planned for only by a learner who aims at it or studies its course.
OPT_IN = {"b2-keg": "oknos-b2"}


def tracked(profile: dict | None = None) -> dict[str, Blueprint]:
    """The exams this learner tracks: A2 + history and B1 always, B2 when target_exam or the course is B2's."""
    if profile is None:
        try:
            profile = json.loads(paths.profile_path().read_text(encoding="utf-8"))
        except (OSError, ValueError):
            profile = {}
        profile = profile if isinstance(profile, dict) else {}
    return {k: bp for k, bp in load_blueprints().items()
            if k not in OPT_IN or profile.get("target_exam") == k or profile.get("curriculum") == OPT_IN[k]}


def level_blueprints(folder: Path | None = None) -> dict[str, Blueprint]:
    """The level tests, in the order of their level (A1, A2, B1, B2)."""
    out = [bp for bp in load_blueprints(folder, levels=True).values() if bp.kind == "level"]
    return {bp.id: bp for bp in sorted(out, key=lambda b: LEVELS.index(b.level))}


def find(blueprint_id: str | None) -> Blueprint | None:
    """A blueprint of either kind (a mock may run an exam or a level test)."""
    return load_blueprints(levels=True).get(blueprint_id) if blueprint_id else None


def all_task_ids() -> dict[str, tuple[Blueprint, UnitSpec, TaskSpec]]:
    out = {}
    for bp in load_blueprints(levels=True).values():
        for u in bp.units:
            for t in u.tasks:
                out[t.id] = (bp, u, t)
    return out


def blueprint_for_task(task_id: str | None) -> Blueprint | None:
    if not task_id:
        return None
    entry = all_task_ids().get(task_id)
    return entry[0] if entry else None


def json_schema() -> dict:
    return _adapter.json_schema()
