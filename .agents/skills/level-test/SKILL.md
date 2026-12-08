---
name: level-test
description: Write another form of a level test of the Oknos courses (A1, A2, B1 or B2): a short test in the real exam's format, with new questions, checked twice and solved blind, that the learner takes from the Exam screen's road. Use when the learner says "give me another A1 test", "write a new form", "I took all the forms", "bir A1 testi daha", "yeni bir form yaz", "seviye testini tekrar çözmek istiyorum", or when the Exam screen's next step asks for a form.
---

# Another form of a level test

The book's level tests (`docs/design/EXAM-AND-LEVEL-TESTS.md`) are optional, short tests in the real exam's format at the end of each level: A1 after lesson 12, A2 after lesson 24, B1 after the bridge (in the Oknos B1 course, after its chapter b1-13), B2 at the end of the Oknos B2 course (b2-13). The Exam screen's road shows the tests of the learner's active course. Each form counts once, so a learner who has taken the shipped forms needs a new one. A wrong key in a test is worse than in practice: there is no feedback until the part is handed in, and it misleads the verdict. So every form is checked twice and solved blind before it is offered.

**First read** `docs/COACHING.md` (§2 the learner, §5 the quality rules, §12 mocks), the design's §5 (direction B) and §6.2 (the form specification), and the blueprint of the level: `exams/level-a1.json`, `level-a2.json`, `level-b1.json` or `level-b2.json`. Its units, task ids, item types and question counts are binding.

## 1. Which level

1. Run `uv run oknos report --for level-test` (the sections this skill reads; in a headless run the app has already written it to a file: read that instead). Read `level_tests` and `next_step`.
2. Write for the level the learner asked for. Otherwise: the level whose road column is "you are here", or the level of a part `below` or `close_below` (the learner retakes that part from a new form).
3. If that level still has a form in state `new`, say so in one line and stop: there is one to take.

## 2. Model the shipped forms, never copy them

Read the shipped forms of that level in `content/open/level-tests/items/` and **their review notes** in `content/open/level-tests/review/`. The review notes list the faults found before (a statement its notice alone cannot decide, broken dialogue turns, grammar not yet taught, a second defensible answer). Do not repeat them.

Write a new form with the same shape and difficulty and **different situations, texts, dialogues and speaking cards** from every existing form and from what the learner has met (`covered`, `recent_wrong` in the report). Topics from the learner's life where they fit (COACHING §2).

- The level's words and grammar only: A1 uses lessons 1–12 and `content/open/oknos-book/items/words-a1.json`; A2 lessons 1–24 and words A1–A2; B1 the bridge and `beyond_a2` (for a learner in the Oknos B1 course, also its chapters, `content/open/oknos-b1/lessons/`); B2 the Oknos B2 course's chapters and outline (`content/open/oknos-b2/lessons/`) and `beyond_b1`. Search the chapters (`content/open/oknos-book/lessons/`) before using a form you are unsure is taught.
- Tags: A1 items carry the level's own tags (`lt-a1.*`); A2, B1 and B2 items carry **the real exam's tags** the level task accepts (its `accepts` in the blueprint, e.g. `a2ltr.reading.notices_tf`), so their answers count for the exam's readiness. `level` is the level.
- History (A2): facts only from the official syllabus, in your own words; a `source` with the syllabus section.
- Every question has `explain` {en, tr} quoting the words that decide it; rubrics in the exam's Greek wording with en/tr; each part opens with its easiest task.

Write it as a private generated pack: `<learner_dir>/generated/level-tests-own/` with a `pack.json` (`"id": "level-tests-own"`, `"visibility": "generated"`, `"licence": "private"`, `"mock_only": true`), the items in `items/<level>-own-<n>.json` and the mock in `mocks/<level>-own-<n>.json`:

```json
{"id": "a1-own-1", "blueprint": "level-a1", "created": "<today>",
 "title": {"en": "A1 level test · your form 1", "tr": "A1 seviye testi · senin formun 1"},
 "sections": [{"unit": "reading", "items": ["level-tests-own/a1o1-..."]}, ...]}
```

The mock's id equals its file name. The sections follow the blueprint's units, the items in paper order.

## 3. Check twice, then solve it blind

1. `uv run oknos validate <learner_dir>/generated/level-tests-own`: no problems, and no note that a task's question count differs from the blueprint.
2. **Blind solve**: answer every question from its stimulus, prompt and options alone, before reading the keys; write your answers down. Any disagreement, or a second answer you could defend, is a fault: reword the item or replace it. Then check the Greek once more.
3. `uv run oknos validate <learner_dir>` and `uv run oknos reload`.

## 4. Tell them

In their language, in two or three lines: the form is on the Exam screen's road under its level; each part has its own clock and one part a day is fine; after a part is handed in, "See the answers" shows what was right and why; writing and speaking are marked afterwards ("mark my test"). Mention how many blind-solve faults you fixed.
