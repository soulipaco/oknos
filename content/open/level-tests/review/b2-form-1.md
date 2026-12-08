# Review: B2 level test, form 1

Drafted by Sonnet, reviewed by Opus on 2026-12-08, against the blueprint `exams/level-b2.json` (the B2 exam `exams/b2-keg.json` at about half length), the Oknos B2 course's outline and items (`content/open/oknos-b2/`), and the earlier forms' review notes. The Centre for the Greek Language's sample papers were not opened.

## What was checked
- A blind solve of all 39 scored questions (reading 14: phrases 6, multiple choice 4, summary 4; use of language 13: extra word 5, derivation 4, gap text 4; listening 12: notes 6, discussion table 6) from a printout without keys, explanations or translations, then compared with the keys.
- Each key for a second defensible answer, each distractor for the reason it is wrong, the Greek of every text, model answer and speaking card, and the speaker turns of the three-person discussion.
- `oknos validate` of the pack (no question-count note) and the glossary (`oknos words`: every tappable word has a meaning).

## Blind solve
39 of 39 answers agreed with the keys. It flagged two questions:
- Use, gap text {3}: «θα ήθελα να με επισκεφτείς {3} τακτοποιήσω τα πράγματά μου» took «αφού» (key) and «προτού» (a visit to help unpack) alike.
- Reading summary {4}: the extra «πηγή» («μια παλιά πηγή νερού») was defensible for a cistern of rainwater.

## Fixes
- Gap text: the e-mail now says «δεν υπάρχει ούτε μια καρέκλα ελεύθερη» before the gap, so only «αφού» fits; translation and explain follow.
- Summary: the extra «πηγή» is now «στέγη», a word of the text that holds no water.
- Multiple choice 2: «δεν θα κρατήσει» after «πίστευε» is now «δεν θα κρατούσε» (the future in the past), «ένα χρόνο» «έναν χρόνο».

## Left as written
- The gap-phrases keys «θα επιτρέπεται μόνο» and «γεγονός που», which the drafter asked about, are natural in a municipal notice.
- The recordings are one `tts` string each, read by the browser's voice until clips are made (`scripts/ship_voice.py`).
