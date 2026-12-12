"""Verb paradigms from the book's teaching tables, for the Verbs screen (2026-12-12, the redesign's §5.5).

A chapter teaches a verb in a table: a row per person (εγώ, εσύ, αυτός / αυτή / αυτό, …) and a column per verb,
headed by the verb (`content/open/oknos-book/lessons/lesson-02.json`: είμαι; lesson 3: μένω, δουλεύω, γράφω,
διαβάζω). The practice items have only some of those forms (five of είμαι's six), so the Verbs screen would show
a gap where the book taught a form. This module reads such tables, so every taught form can be seen and heard.

Nothing is guessed. A table counts only when its first column names persons and a header cell is a verb that has
practice forms; a column counts only when those forms confirm it: at least one practice form of that verb and person
is the form in the table, and none of the tense contradicts it. The tense is the tense of the forms that agree. A
column with no confirming practice form is left out, so a table never adds a form the items cannot vouch for.
Forms that were never taught stay locked on the screen; missing ones stay missing.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from oknos import greek

# The personal pronouns of a table's first column, folded (greek.fold), and the person each names.
PRONOUNS = {"εγω": "1sg", "εσυ": "2sg", "αυτοσ": "3sg", "αυτη": "3sg", "αυτο": "3sg",
            "εμεισ": "1pl", "εσεισ": "2pl", "αυτοι": "3pl", "αυτεσ": "3pl", "αυτα": "3pl"}
MIN_PERSONS = 3  # a table with fewer person rows is about something else (possessives, a pair of adjectives)
_PAREN = re.compile(r"\(([^()]*)\)")


@dataclass
class Cell:
    lemma: str
    tense: str
    person: str
    pronoun: str
    form: str            # as the book writes it: μένουν(ε)
    say: str             # what the voice reads: μένουν
    gloss: dict | None   # the table's own translation of the row ({en, tr}), when it has one
    stage: str           # the stage whose chapter teaches it


def person_of(cell) -> str | None:
    """εγώ -> 1sg; "αυτός / αυτή / αυτό" -> 3sg; anything else (or a mix of persons) -> None."""
    if not isinstance(cell, str) or not cell.strip():
        return None
    persons = {PRONOUNS.get(greek.fold(p.strip())) for p in re.split(r"[/,]", cell) if p.strip()}
    return persons.pop() if len(persons) == 1 and None not in persons else None


def variants(form: str) -> set[str]:
    """Every way a table cell may be answered, folded: μένουν(ε) -> μενουν, μενουνε; "a / b" -> both."""
    out = set()
    for part in form.split("/"):
        part = part.strip()
        if not part:
            continue
        out.add(greek.fold(_PAREN.sub("", part)))
        out.add(greek.fold(_PAREN.sub(r"\1", part)))
    return {v for v in out if v}


def spoken(form: str) -> str:
    """The form the voice reads: the first of "a / b", without the bracketed optional letters."""
    return " ".join(_PAREN.sub("", form.split("/")[0]).split())


def _tables(chapter):
    for section in chapter.sections:
        for block in section.blocks:
            if getattr(block, "type", None) == "table":
                yield block


def from_chapters(catalog, curriculum, practice: dict[str, list[dict]]) -> list[Cell]:
    """The confirmed cells of the active course's verb tables, in the order the course teaches them.

    `practice`: lemma -> its practice forms ({tense, person, answers: folded accepted answers}). The first chapter
    to teach a (lemma, tense, person) wins."""
    order = {s.id: i for i, s in enumerate(curriculum.stages)}
    chapters = sorted((ch for (cur, _), (_, ch) in catalog.chapters.items() if cur == curriculum.id and ch.stage in order),
                      key=lambda ch: order[ch.stage])
    lemmas = {greek.fold(lemma): lemma for lemma in practice}
    seen: set[tuple[str, str, str]] = set()
    cells: list[Cell] = []
    for ch in chapters:
        for table in _tables(ch):
            persons = [person_of(row[0]) for row in table.rows]
            if sum(p is not None for p in persons) < MIN_PERSONS:
                continue
            # the translation column: every cell an explanation in both languages ({tr, en}), not Greek text
            gloss_col = next((j for j in range(1, len(table.head))
                              if all(not isinstance(row[j], str) or not row[j].strip() for row in table.rows)
                              and any(not isinstance(row[j], str) for row in table.rows)), None)
            for j, head in enumerate(table.head):
                lemma = lemmas.get(greek.fold(head)) if j and isinstance(head, str) else None
                if lemma is None:
                    continue
                column = {p: row[j] for p, row in zip(persons, table.rows) if p and isinstance(row[j], str) and row[j].strip()}
                tense = confirmed_tense(column, practice[lemma])
                if tense is None:
                    continue
                for p, row in zip(persons, table.rows):
                    if p not in column or (lemma, tense, p) in seen:
                        continue
                    seen.add((lemma, tense, p))
                    cell = row[gloss_col] if gloss_col is not None else None
                    gloss = cell.model_dump() if hasattr(cell, "model_dump") else cell if isinstance(cell, dict) else None
                    cells.append(Cell(lemma=lemma, tense=tense, person=p, pronoun=row[0].strip(), form=column[p].strip(),
                                      say=spoken(column[p]), gloss=gloss, stage=ch.stage))
    return cells


def confirmed_tense(column: dict[str, str], forms: list[dict]) -> str | None:
    """The tense whose practice forms agree with this column (one at least, and none against), else None."""
    agree: dict[str, int] = {}
    against: set[str] = set()
    for f in forms:
        cell = column.get(f["person"])
        if cell is None or not f["tense"]:
            continue
        if variants(cell) & f["answers"]:
            agree[f["tense"]] = agree.get(f["tense"], 0) + 1
        else:
            against.add(f["tense"])
    good = [(n, t) for t, n in agree.items() if t not in against]
    return max(good)[1] if good else None
