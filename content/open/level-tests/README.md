# Level tests

Original, optional tests of the Oknos book's levels, written for the app's mock-exam engine. This folder holds three forms each of the A1, A2 and B1 tests and, since 2026-12-08, of the **B2 test** that closes the Oknos B2 course (`exams/level-b2.json`: reading, use of language, listening, writing and speaking, each out of 20, 39 scored questions; items tagged with the B2 exam's `b2keg.*` tasks). The B1 forms close both the book's bridge and the Oknos B1 course (`after_stages` in `exams/level-b1.json`). Every form follows the specification in `docs/design/EXAM-AND-LEVEL-TESTS.md` (§5 and §6.2) and has a review note in `review/`; the A1 specification is below.

- **Licence:** CC BY-SA 4.0, like the other open packs. All text is original; no exam paper or textbook text is used. The picture is a scene of the open book (`pictures/`).
- **Kept for the tests (`mock_only`):** the items of this pack are never served in daily practice or on the practice screens. They appear only in the mock that lists them (`mocks/a1-form-1.json`, blueprint `exams/level-a1.json`), so a form stays unseen until the learner takes it.
- **Items:** ids `a1f1-…`, all level A1, tagged with the blueprint's `lt-a1.*` tasks. Every question has an `explain` line for the feedback.

## The A1 form specification

- Four parts, each timed alone: reading 15 min, listening 12 min, writing 15 min, speaking 5 min; each part is out of 20.
- Reading: 5 notices of 10–30 words with 2 true/false statements each (10 questions); one 50–70-word text with 6 gaps and a bank of 8 words (2 distractors that fit no gap).
- Listening (each recording plays twice): a 40–60-word voice message with 5 gaps; 5 two-to-four-line dialogues to place (7 places, 2 unused); one dialogue of 8–12 lines with 5 multiple-choice questions.
- Writing: one note of 25–35 words with 3 content points. Speaking: about yourself, one picture, one simple exchange from a card. The coach marks both.
- Language: at least 95% of running words from lessons 1–12 and the book's A1 word list (names and glossed words aside); present tense, simple questions, numbers, times, days, everyday places.
- Each part opens with its easiest task; exactly one defensible answer per question.
