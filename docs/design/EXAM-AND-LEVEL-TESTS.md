# Level tests and an Exam screen that says what to do

Design, 2026-12-05. Status: **decided** (the maintainer, 2026-12-05: "go as you think is right": direction B and every recommendation in §8); being built in the order of §6.3. Screenshots and the mockup are in [`exam-and-level-tests/`](exam-and-level-tests/).

## Türkçe özet

**Sorun.** Sınav ekranı bugün yalnızca "geçer miydin?" sorusunu soruyor ve aylarca aynı cevabı veriyor: "henüz yeterli kanıt yok". Ne yapman gerektiğini söylemiyor. "Sınav görevleri çalış" düğmesi çubukları hiç oynatmıyor, çünkü getirdiği 22 kartın hiçbiri sınav görevi değil (A1 ders alıştırmaları); hazırlık hesabı ise yalnızca sınavın seviyesindeki (A2) sınav biçimli görevlere ilk denemeleri sayıyor. Repoyla gelen içerikte A2 dinleme için yalnızca 3, tarih için hiç görev yok: o çubuklar bu içerikle hiçbir zaman sayı gösteremez. "Deneme sınavları" düğmesi "hazır deneme yok" diyen bir kutuya gidiyor.

**Kanıt ne diyor.** Sınama etkisi (kendini test etmek, tekrar okumaktan daha iyi öğretir), aralıklı tekrar ve geri bildirim en güçlü bulgular. Gerçek sınav biçiminde deneme biçime alıştırır ve sınav kaygısını azaltır; her bölümden sonra doğru cevapları ve nedenlerini göstermek, testi bir öğrenme anına çevirir. Ama tek bir kısa test ölçüm hatası taşır, bu yüzden sonuç bir aralık olarak verilmeli ve sınıra yakın sonuçlar "sınırda" denmeli. "Geriye doğru tasarım" (önce hedef, sonra kanıt, sonra plan) ve %80 gibi geçme çizgileri ise kanıttan çok gelenek.

**Üç yön.**
- **A. Hafif ara sınavlar:** her seviyenin sonunda 30 dakikalık, otomatik puanlanan okuma-dinleme-dil testi. Ucuz, ama sınavın %40'ını oluşturan yazma ve konuşmayı ölçmez ve sınav hazırlık çubuklarını beslemez.
- **B. Sınav biçiminde seviye testleri (önerilen):** A1, A2 ve B1 testleri gerçek sınavların bölümlerini yarım uzunlukta taklit eder (A2 testi: tarih, dinleme, okuma, yazma, konuşma; yaklaşık 65–70 dakika, bölüm bölüm, günde bir bölüm olabilir). Her seviye için 3 özgün form gelir, ajan istenirse yenisini yazar. A2 ve B1 testlerinin cevapları doğrudan sınav hazırlığını besler. Ekran en üstte tek bir "sıradaki adım" kartı gösterir: ne, neden ve bunun hangi çubuğu değiştireceği.
- **C. Uyarlamalı tek ölçek:** Cambridge veya Duolingo gibi, her an alınabilen 15 dakikalık uyarlamalı test. Ölçek, çok sayıda öğrencinin cevaplarıyla ayarlanmayı gerektirir; Oknos yerel ve tek kişilik olduğu için bu yapılamaz, sonuç sahte bir kesinlik olur. Önerilmiyor.

**Öneri: B.** Önce ekranı yeniden düzenle (sıradaki adım kartı, her satırda "bunu ne değiştirir"); sonra 12. dersten sonra gelecek A1 testinin ilk formunu yap (bugünkü hızla 4–5 gün sonra lazım); sonra A2 sınav biçiminde açık bir alıştırma bankası (özellikle tarih ve dinleme), A2 ve B1 formları ve ajanın yeni form yazma becerisi. Resmî geçmiş sınavlar (paralel oturumun modülü) senin bilgisayarında deneme sınavı olur; son altı haftaya en az ikisini görülmemiş olarak sakla.

**Kararlar (5 Aralık 2026):** "doğru bulduğun gibi ilerle" dedin; §8'deki önerilerin hepsi alındı: geçme çizgisi (önerim: her bölümde %60), test uzunluğu, testi geçince kitabın o seviyesini "bitti" saymak, A1 testinde yazma ve konuşmanın zorunlu olup olmaması.

---

## 1. The problem

The maintainer, 2026-12-05: the Exam screen "does not satisfy me at all". It never says what to do; "Practise exam tasks" did not move any bar; "Mock exams" said none was ready; and what was built has no methodological or scientific basis.

What the screen does today, on a throwaway learner with 50 simulated days (`scripts/simulate.py`, the shipped open content only):

![Today's Exam screen, A2+ selected](exam-and-level-tests/today-1-a2-verdict.jpg)

*The whole screen above the fold: a verdict that says nothing can be said, five question marks, and two buttons.* The full page, B1 selected, is [`today-0-b1-full-page.png`](exam-and-level-tests/today-0-b1-full-page.png).

![The details: what each unit needs](exam-and-level-tests/today-2-a2-details.jpg)

![What "Practise exam tasks" serves](exam-and-level-tests/today-3-practise-exam-tasks.jpg)

*"Exam task 1 of 22" is a card asking which number εκατόν πενήντα is. None of the 22 cards carries an exam tag.*

### 1.1 Why nothing moves: the mechanism

Readiness (`src/oknos/readiness.py`, SPEC §5.3) is deliberately strict, and its rules are sound on their own: only the **first attempt** at an item counts, only items **tagged with an exam task** (`exam_task`), only at the **exam's level or above**, and a unit shows a number only after **6 such first attempts** (2 coach marks for writing and speaking). The screen's buttons feed none of that:

| What the learner presses | What happens | Why no bar moves |
|---|---|---|
| **Practise exam tasks** | `startSession("choose", …, {what: "tasks"})`: the "task" segment of chosen practice, from **reached stages** only | At lesson 8 every reached stage is A1, and the chosen cards are the chapters' practice items (numbers, reading, dialogues). In the session above, **0 of 22** carry an `exam_task`; the 11 A1 items in the open content that do carry one are below the A2 level and are not evidence either. |
| **Mock exams** | Scrolls to "No mock exam is ready. Open your agent and say 'give me a mock exam'." | A mock exists only after the agent writes one. The button is a dead end for anyone who does not open a terminal. |
| **Make or update my plan** / **Have a mock exam prepared** | Start a Coach run | Useful, but nothing on the screen says when or why. |

### 1.2 The content cannot feed the bars either

Exam-format items in the shipped open content, by level (counted from the catalog on 2026-12-05):

| A2 + history unit | Items at A2 (count as evidence) | Needed for a number | Can it ever show a number from shipped content? |
|---|---:|---:|---|
| History & culture | **0** | 6 | **No** |
| Listening | **3** (fill 1, dialogue 1, places 1) | 6 | **No** |
| Reading | 6 (gap text 2, notices 4) | 6 | Only by using every one, with no reserve |
| Writing | 2 prompts | 2 marks | Only with the agent marking both |
| Speaking | 4 cards | 2 marks | Only with the agent marking |

B1 has one item for each of its 12 tasks (10 in `open-b1-bridge`). So for a learner on a fresh clone, the A2 + history verdict can never leave "not enough practice", whatever they do in the app. On the maintainer's machine the coach can write more, but nothing on the screen asks for it.

### 1.3 The deeper problem: the screen answers the wrong question for most of the journey

"Would you pass today?" is the right question **six weeks before an exam**. At lesson 8 of 24 the honest answer is "no, and it cannot be measured yet": the exam is A2, and A2 is lessons 13–24. For the first months the useful questions are different:

1. *What should I do now?* (Almost always: the next chapter.)
2. *Am I learning what the level needs, in every skill?* (A level test answers this; the book's per-lesson "test me" checks answer it for vocabulary only.)
3. *How far am I from the exam, and is the pace enough?* (The plan answers this, but it sits below the fold, empty until the agent writes it.)

The current screen leads with question 4 (*would I pass?*) and buries 1–3. That, more than any single bug, is why it feels useless.

### 1.4 What is sound and should be kept

- First attempts only; no evidence below the exam's level; a range rather than a point; "not enough evidence" rather than a guess. These follow measurement practice (§3.6) and protect the maintainer from booking on false confidence.
- Writing and speaking count only through marks against the exam's criteria.
- Mocks timed on the server's clock, with the clock running while away, scored with the blueprint's points.
- Both blueprints (`exams/a2ltr.json`, `exams/b1-keg.json`), checked against the official sources.

## 2. What the design must do

From the maintainer (2026-12-05), stated as requirements:

- **R1. A real level test at the end of each level** (A1, A2, B1) of the Oknos book.
- **R2. Optional, never blocking.** Failing it never keeps the learner from reading on. It can be taken **at any time**, not only at the end of the level.
- **R3. Several alternative forms per level**, so a retake does not show the same questions; the learner can **ask for more forms**, which the agent writes.
- **R4. The Exam screen answers "what should I do now, and why"**, and every action it offers changes something the screen shows.
- **R5. Official past papers** (A2 + history now; B1 samples) become the default mocks on the maintainer's machine, through the opt-in module another session is building. For everyone else Oknos ships **original material only**. The design uses official mocks when present and original forms otherwise.
- **R6. Grounded in evidence**, with what the evidence supports kept apart from what is convention.

And from the guardrails (AGENTS.md): local only, the app works without an agent running, the coach writes files and never the database, few dependencies, UI in English and Turkish, the Defter design system.

Backward design (§3.5) gives the order of the argument: **the result we want** (pass the A2 + history exam at a session the maintainer books, or B1 if that becomes the target) → **the evidence that would show it** (exam-format performance at the exam's level, under the exam's time, in every unit; and on the way there, evidence that each level is in place) → **the learning plan** (the book, practice, level tests, mocks), each step on the screen tied back to the evidence it produces.

## 3. What the evidence says

Two research notes were compiled for this design on 2026-12-05 (in the session notes, outside the repo); every source below was found and checked there, and numbers taken second-hand are marked. Two caveats hold for all of it: almost all of the learning research is on school and university students, not adults preparing for a language certificate, and none of it is about Greek or these two exams.

### 3.1 Testing yourself teaches (retrieval practice)

- Taking a test on material improves long-term retention more than restudying it: better at two days and a week, though restudy wins at five minutes (Roediger & Karpicke 2006). A review of ten study techniques rated only two "high utility": practice testing and spaced practice (Dunlosky et al. 2013).
- Meta-analyses agree on the size, about **g = 0.5 against restudy** (Rowland 2014: 0.50; Adesope et al. 2017: 0.51; Yang et al. 2021, 222 classroom studies: 0.50).
- **Feedback** adds to it in two of the three (Rowland: 0.73 with, 0.39 without; Yang et al.: 0.54 with, 0.37 without); without feedback, a practice test on which the learner got half or less right had no effect (Rowland).
- **A practice format that matches the final test** helps more (Yang et al.: 0.53 against 0.40), as transfer-appropriate processing predicts (Morris, Bransford & Franks 1977). Transfer to new questions is real but smaller, d = 0.40 (Pan & Rickard 2018); quizzes on facts alone did not help higher-order questions, mixed quizzes did (Agarwal 2019).

**For this design:** a level test is a learning event as well as a measurement. Show **corrective feedback after every part** (today's mocks show scores only), build forms from the exam's own task types, and keep items within reach.

### 3.2 Spacing

- Spaced practice beats massed practice, and the best gap grows with the time until the test (Cepeda et al. 2006, 839 assessments), from about 20–40% of the retention interval for a week to about 5–10% for a year; too short a gap costs more than too long (Cepeda et al. 2008).
- In second-language learning the spacing effect is medium to large on delayed tests (Kim & Webb 2022, 48 experiments).

**For this design:** do not offer form B straight after form A; space forms and mocks over the time left. The next step can time the "next check" from the exam date. (The 10–20% rule is a rule of thumb, not a formula.)

### 3.3 Trying before learning (pretesting)

- Answering questions before studying beat extra study time, **even for the questions answered wrong** (Richland, Kornell & Kao 2009; Kornell, Hays & Bjork 2009). A preregistered meta-analysis found g ≈ 0.54 for the material that was pre-questioned and near zero for material that was not (St. Hilaire et al. 2024, second-hand figures); the benefit depends on the procedure (Pan & Carpenter 2023).

**For this design:** "take it at any time" (R2) is defensible: an early try works as a pretest, provided feedback and the chapters follow. It should be stored and shown as a **preview**, never as a failed verdict, and it is not readiness evidence.

### 3.4 Practice aimed at the gap, and feedback that says where to next

- Deliberate practice, aimed at the current weakness (Ericsson, Krampe & Tesch-Römer 1993), matters but explains less than once claimed: 12% of performance variance overall and 4% in education (Macnamara, Hambrick & Oswald 2014).
- Formative assessment's effects of 0.4–0.7 (Black & Wiliam 1998) are probably optimistic; stricter reviews find about 0.2 (Kingston & Nash 2011; Bennett 2011).
- Feedback should answer three questions: *where am I going, how am I going, where to next* (Hattie & Timperley 2007). Its effect depends on its kind: grades and praise 0.24, corrective 0.46, **high-information feedback (what was wrong, why, what to do next) 0.99** (Wisniewski, Zierer & Hattie 2020).

**For this design:** the Exam screen is a feedback device, and Hattie & Timperley's three questions are its layout: the pass rule per part, the evidence per part, and **one next action at the largest gap**. "62%, not passed" is the weakest kind of feedback; "listening: you missed the times in messages; four tasks on times, then part B of form 2" is the strongest.

### 3.5 Backward design

- Wiggins & McTighe's *Understanding by Design* orders design in three stages: desired results, then acceptable evidence, then the learning plan; the evidence must assess what the results name.
- **It is a design framework, not a tested intervention**: its authors' own research-base paper says direct causal evidence cannot be given (McTighe & Seif, n.d.).

**For this design:** used as the order of the argument (§2), not as evidence. The blueprints are stage 1; level tests and mocks are stage 2, so every form samples every part the pass rule judges; the book and daily sessions are stage 3.

### 3.6 How much a short test can tell, and where a pass line comes from

- **Reliability grows with length** (Spearman 1910; Brown 1910): a 20-item test of reliability .70 becomes about .82 at 40 items and about .54 at 10.
- **Short tests misclassify near the line.** With a line at 70%, a learner whose true level is 60% passes a 20-item test about a quarter of the time, and a learner at 80% fails it about one time in eleven (binomial calculation in the research note). Short scales leave a wide band around the cut where individual decisions are unreliable, and should be combined with other information (Emons, Sijtsma & Meijer 2007); the *Standards* ask for the error of measurement near a cut score (AERA, APA & NCME 2014, standard 2.14).
- For a part of 15–18 right/wrong questions, the binomial standard error near a 60% line is about **2 questions** (√(n·p·(1−p)) ≈ 1.9–2.1), about 12 percentage points. That is the "close to the line" band of §5.
- **Wilson intervals** are recommended for small n (Wilson 1927; Brown, Cai & DasGupta 2001), as `readiness.py` already uses: 16 of 20 right gives 58–92% at 95%.
- **There is no authoritative minimum number of items per skill.** It depends on how far the learner is from the line.
- **Pass lines are judgement.** Mastery learning works on tests close to what was taught (Kulik, Kulik & Bangert-Drowns 1990; little effect on standardised tests, Slavin 1987), and stricter mastery criteria give larger effects at the cost of time (Kulik & Kulik 1987), but **no study derives an optimal cut**: 80% and 90% are convention (Bloom 1968). Responsible cut scores come from structured judgement (Angoff 1971; Bookmark; contrasting groups: Cizek & Bunch 2007), within a linking process of familiarisation, specification, standardisation, standard setting and validation (Council of Europe 2009; ALTE 2011).

**For this design:** decide per part, as the real rules do; show a range, not a point; call a result within one standard error "close to the line" and offer the same part of another form; combine a test with mocks and practice evidence before saying "ready". Anchor the level test's line to the exams' own per-part rules rather than to a generic 80%, and say that it is a judgement.

### 3.7 Format familiarity, retakes, anxiety, and how others present readiness

- **Retesting raises scores** (Hausknecht et al. 2007, 107 samples): d = 0.46 on the **identical form**, 0.24 on an **alternate form**, 0.70 with coaching. The gain on identical forms shrinks with time; on alternate forms it does not. Earlier: Kulik, Kulik & Bangert (1984).
- Test preparation and coaching give real but **modest** gains (Powers & Rock 1999; Briggs 2009, both second-hand figures). For a language exam, focused IELTS preparation showed no clear advantage in writing gains over general academic-writing courses (Green 2007). Test-wiseness, using a test's format to score higher, was defined by Millman, Bishop & Ebel (1965).
- **Practice tests do not raise anxiety; they lower it** (Yang et al. 2023, 24 studies: g = −0.52), and **easier practice tests lower it more**. In classrooms using retrieval practice, 72% of students said it made them less nervous (Agarwal et al. 2014, self-report). Anxiety is negatively related to test scores (von der Embse et al. 2018).
- **No peer-reviewed study shows how well IELTS or TOEFL practice tests predict the real score**; the claims are vendors'. ETS has studied it (Gu & Xi 2015; Ling, Powers & Adler 2014), but only abstracts could be read. That a mock in the real format predicts the real result rests on content and format similarity: plausible, not shown.
- **How established tests present it** (official pages, read 2026-12-05):
  - Cambridge says its practice-test score tables give "an indication of … readiness", are **"a useful diagnostic tool"**, and must not predict precise scores; it asks for care within **±3 scale points of a level's cut**, since a learner just above it may not reach it in the live exam.
  - The Duolingo English Test's practice test shows a **score range**, can be taken any number of times with new questions from a bank of over 10,000, and is "not as accurate as the real test".
  - TOEFL's practice tests can each be taken **only once**; a retake is a new form.
  - IELTS's (now closed) Progress Check gave a band per skill and overall, with a warning of variability between attempts.
  - Busuu's end-of-level test can be retaken after **two weeks**; Babbel's and Busuu's placement tests give a *suggested* level and mark nothing done.
  - Goethe B1 modules pass at **60/100**; DELE B1 needs 60/100 and 30 in each of its two groups; Ελληνομάθεια B1 needs **60% in every skill**.

**For this design:** alternate forms are necessary, not a nicety; never reuse a form for a readiness number; space retakes. Expect format familiarity to buy a little, not a lot: the screen should not oversell technique. Keep tests low-stakes, pausable between parts, and **start each part with its easiest task**. Present a level test, like Cambridge, as a diagnostic with a borderline band, not as a prediction.

### 3.8 The exams and the levels

- **Ελληνομάθεια B1** (Centre for the Greek Language, ΚΕΓ: guide 2022, B1 structure table): four skills of 25 points; reading 40 min (4 tasks), listening 25 min (2 tasks), writing 55 min (2 texts of about 150 words), speaking about 12 min in pairs; **at least 60% in every skill**, no overall total. The writing scale is published (holistic, five bands of five points; the pass mark of 15 tops the 11–15 band), and since **October 2025 the speaking criteria too** (five criteria, each 1 / 2–3 / 4–5 at A1–B1). Two sample series are published, with one MP3 and no answer keys. From October 2026 reading and listening are machine-marked from a shaded answer sheet. "Use of language" is a separate unit only from B2.
- **A2 + history** is run by the Ministry of Education's General Secretariat (ΓΓΕΕΚ&ΔΒΜ), not by ΚΕΓ (ΚΥΑ 140304/Κ1/2021, art. 9): five units of 20 points; **at least 50 overall and half the points in four of the five units** (art. 12). Past papers with answer keys and audio are published for 2022, 2024 and 2026A, with the history syllabus and the language syllabus. There is **no official history question bank** (the bank on the Ministry of the Interior's site is for the citizenship exam, ΠΕΓΠ).
- **CEFR**: the self-assessment grid's A1, A2 and B1 lines (Council of Europe 2001, Europass copy) set the can-dos of §4: for example reading, A1 "familiar names, words and very simple sentences, for example on notices and posters"; A2 "very short, simple texts"; B1 "texts that consist mainly of high frequency everyday or job-related language". The Companion Volume (2020) refines the scales.

### 3.9 Self-assessment

- Self-assessment correlates only moderately with measured language ability: r ≈ .63 in an older meta-analysis (Ross 1998, second-hand) and **r = .47** across 67 studies (Li & Zhang 2021). Lower-proficiency learners tend to overestimate themselves (Butler 2024; the pattern of Kruger & Dunning 1999, partly statistical).

**For this design:** "would you pass today?" must come from performance on exam-format items, never from how the learner feels. Asking for a guess before a test and showing it next to the result can be calibration practice, not evidence.

### 3.10 Supported, contested, convention

| Well supported (several meta-analyses agree) | Supported but small, contested or indirect | Convention or expert judgement |
|---|---|---|
| Practice tests beat restudy (g ≈ 0.5) | Mastery learning's size | Backward design as the order of work |
| Corrective, high-information feedback adds a lot | Formative assessment's 0.4–0.7 (0.2 in stricter reviews) | 60%, 70% or 80% as a pass line |
| A practice format matching the final test helps | The share explained by deliberate practice | A number of items per skill |
| Spacing beats massing | Gains from coaching and format familiarity (real, modest) | Angoff-style pass lines (structured judgement) |
| Pretesting helps the pretested items | | The 10–20% spacing rule |
| Retesting on the same form inflates scores; alternate forms much less | | That a mock in the real format predicts the real score |
| Practice tests lower test anxiety | | Half-length tests as a level check |
| Self-assessment is only moderately accurate | | |
| Short tests misclassify near a cut (statistics) | | |


## 4. What a level test has to sample

The book's levels (`curricula/oknos-book.json`): **A1** is the intro and lessons 1–12 (12 is the review of 7–11), **A2** is lessons 13–24 (24 reviews 19–23), and **B1** is one bridge stage ("Towards B1"). So the natural places for the tests are after lesson 12, after lesson 24 and after the bridge. The B1 test therefore measures the B1 *exam* more than the book, which only reaches towards it; it should say so.

Two anatomies are available, both public:

| | A1 test models | A2 test models | B1 test models |
|---|---|---|---|
| Exam whose format it borrows | Ελληνομάθεια A1's four skills, with A2 + history task types at A1 difficulty, because that is the exam the learner is heading for | **A2 + history** (2026A paper): history, listening, reading, writing, speaking | **Ελληνομάθεια B1**: reading, listening, writing, speaking |
| Can-do it checks (CEFR, §3.8) | understand familiar words and very short notices; short, slow messages; fill a form, a short note; introduce oneself, simple questions | short notices, messages and timetables; short, clear announcements and dialogues; a short e-mail; describe people, places, routines; simple exchanges | the main points of clear texts on familiar matters; notes from a talk; a connected text on familiar topics, a formal letter; describe experiences and justify opinions |
| Book material it draws on | lessons 1–12 vocabulary, grammar and situations | lessons 13–24, plus the official history syllabus's facts | the bridge, plus the B1 additions listed in `exams/b1-keg.json` (`beyond_a2`) |

A level test is a **criterion-referenced** test (does the learner meet the level's can-dos?), not a norm-referenced one (where do they stand among others?). That is what makes a fixed pass line meaningful without a population of test-takers.

## 5. Three directions

### Direction A: light checkpoints

A short, auto-scored check at the end of each level: reading, listening and language use, about 30 questions in one 30-minute sitting. No writing or speaking.

- **Measures:** receptive skills and grammar/vocabulary of the level.
- **Format and length:** mixed selection tasks (multiple choice, true/false, gap with a bank, matching), 30 items, 30 minutes, one sitting, timed.
- **Pass line:** 70% overall.
- **Forms:** 2 shipped per level, original; more from the agent. Review: Opus solves each form blind and compares keys.
- **Feeds:** the level ladder only. It does not count as exam evidence (its tasks are not in the exam's format).
- **The Exam screen shows first:** the next step (rules as in §7), then the level ladder; "Would you pass today?" unchanged below.

Trade-offs: cheapest to build and to take; one sitting fits a 20-minute day badly but a 30-minute one well. But it leaves out writing and speaking, **40 of the 100 points** of A2 + history and half of B1, and the skills learners most often fail. It also does nothing for the empty readiness bars: the learner passes "A2" and the Exam screen still says "not enough practice". Format familiarity, one of the few things test preparation reliably buys (§3.7), is not trained.

### Direction B: exam-shaped level tests (recommended)

Each level test is a **short version of the real exam at that level**, in its parts and task types, at about half length. A level test *is* a mock of a smaller size, run by the mock engine the app already has (`src/oknos/mock.py`: sections, server clock, drafts, no feedback until hand-in).

| | A1 test | A2 test | B1 test |
|---|---|---|---|
| Parts (each timed on its own; one part a day is fine) | Reading 15 min · Listening 12 min · Writing 15 min · Speaking 5 min | History 12 min · Listening 13 min · Reading 15 min · Writing 20 min · Speaking 6 min | Reading 20 min · Listening 15 min · Writing 30 min · Speaking 6 min |
| Scored questions (auto-scored parts) | Reading 16 (notices true/false 10, gap text 6) · Listening 15 (message 5, short dialogues 5, dialogue 5) | History 15 (match 5, multiple choice 5, era 5) · Listening 15 (message 5, dialogue 5, places 5) · Reading 16 (notices true/false 10, gap text 6) | Reading 18 (matching 4, table 6, true/false 4, gap text 4) · Listening 18 (notes 9, table 9) |
| Writing | one note or message, 25–35 words | one e-mail, 40–60 words, semi-formal or friendly in turn | one text, 150 words, friendly or formal in turn |
| Speaking (recorded, marked by the coach) | about yourself; one photo; one simple exchange | about yourself; two photos compared; a role-play card | warm-up; a monologue on a photo with reasons; a role-play with argument |
| Total | about 47 min | about 66 min | about 71 min |
| Scale | each part out of 20 | each part out of 20 (as the exam) | each part out of 25 (as the exam) |

- **Measures:** the level's can-dos (§4) in all four skills (five with history), through the exam's own task types.
- **Pass line (the maintainer's choice, §8):** recommended **60% in every part**, the rule of Ελληνομάθεια B1 (and of the Goethe and DELE B1 exams, §3.7), so "passed A2" means a margin over the A2 + history rule (50 overall, half in four of five). The A2 test also shows the real A2 + history verdict, since its parts are that exam's.
- **Uncertainty is shown, not hidden.** A part of 15–18 questions has a standard error of about 2 questions (§3.6). A part within one standard error of its line is "close to the line: take another form's part to be sure", not "failed" or "passed". A whole test is "passed" when no part is below its line and the learner has taken every part; writing and speaking count once the coach has marked them (until then the result is "passed the parts the app marks; writing and speaking wait for the coach").
- **Feedback after every part.** When a part is handed in, each question shows the right answer and a one-line why, and the result names the tasks that cost the most with one link to practise them. Feedback is what turns a test into learning (§3.1, §3.4); today's mocks show only points.
- **Any time, optional (R2).** The ladder offers every level's test from day one. Before the level is reached the test is labelled *an early try*, and its result is framed as a map of what to learn, not a grade: trying before learning helps later learning when the answers are then shown (§3.3). Failing changes nothing in the book. **Passing** can offer to mark that level's lessons as done, which makes their new words come sooner (§8, decision 3); it never does it by itself.
- **Forms (R3):** three original forms per level are shipped, CC BY-SA, nine in all (`content/open/level-tests/`). They are written to a **form specification** (§6.2), drafted by Sonnet, reviewed and solved blind by Opus, checked by `oknos validate`, and voiced with the shipped Chirp voices. "Ask for another form" starts a Coach run that writes form 4, 5, … into the learner folder, with the same specification and checks. A form counts once: its items are first attempts only the first time, exactly as readiness already works. A taken form can be redone as practice. A retake is offered as **the same part of another form, a week or more later and after practice**: an identical form inflates a retake about twice as much as an alternate one (§3.7), and spacing helps the learning (§3.2).
- **Feeds readiness (R4):** the A2 test's items carry `a2ltr.*` tasks at level A2 and the B1 test's carry `b1keg.*` at B1, so their first attempts are timed exam evidence with no change to `readiness.py`. Written as separate items (one per notice, one per multiple-choice question), one A2 test gives each auto-scored A2 + history unit the 6 first attempts readiness needs, in one go, and the coach's marks of its writing and speaking start those rows. The A1 test does not count towards the A2 exam (it is below its level), which is correct.
- **Feeds the plan:** the report gains `level_tests` (forms available, taken, results per part, close-to-line parts). The `plan` skill sets the level tests as milestones ("A2 test in the week of …") and re-plans from their results; the coach writes practice for the weakest part.
- **The Exam screen shows first:** one *next step* (§7), then the road (the three levels with their tests), then "Would you pass today?" with, in every row, what would change it. See the mockup in §7.

Trade-offs: covers all of the exam and trains its format and timing; reuses the mock engine; makes the readiness bars move from the first A2 test. It costs the most content: nine forms, 4–5 recordings each, reviewed like the book's chapters. Half-length parts are less reliable than the real exam (§3.6), which is why the borderline band and the second form exist. Writing and speaking need the agent to mark them; without an agent the test reports the parts the app scores and says the rest waits.

### Direction C: one adaptive scale

An item bank on a single difficulty scale (an item response theory model), and a 15–20-minute **adaptive** test that can be taken at any time and returns a place on the scale (for example "A2, low"), as Cambridge's placement test and the Duolingo English Test do. Readiness would be predicted from the scale.

- **Measures:** a general proficiency estimate, precise for its length.
- **Format:** each next question chosen by the previous answers; selection items only (adaptive writing and speaking need trained scoring models).
- **Pass line:** a cut point on the scale per level.
- **Forms:** none needed; every test is drawn from the bank.
- **Feeds:** a continuous level estimate; readiness by prediction.

Trade-offs: the shortest test for its precision, and no retake problem. But it rests on **calibration**: every item's difficulty must be estimated from the answers of hundreds of learners. Oknos is local and has one learner per install and no telemetry (a guardrail), so the item parameters would be guesses, and the precise-looking number would be false precision, the thing SPEC §5.3 exists to prevent. It also cannot test writing and speaking, and it does not train the exam's format. **Not recommended.** One idea is worth borrowing: tag every item by level, skill and task so that forms can later be *assembled* from a bank rather than written whole.

### Side by side

| | A. Light checkpoints | **B. Exam-shaped level tests** | C. Adaptive scale |
|---|---|---|---|
| Covers writing and speaking | no | **yes** | no |
| Trains the exam's format and timing | partly | **yes** | no |
| Makes the readiness bars move | no | **yes, from the first A2 test** | only by a prediction we cannot calibrate |
| Honest about uncertainty | yes (a range) | **yes (a range, a borderline band, a second form)** | looks precise, is not |
| Works without an agent | yes | **yes, except marking writing and speaking** | yes |
| Content to write | 6 forms × 30 items | **9 forms × 4–5 parts** | a bank of several hundred items, then calibration we cannot do |
| Fits the 20-minute day | one 30-min sitting | **one part a day** | yes |

## 6. Recommendation: direction B, in this order

**Build direction B, starting with the screen.** It is the only one of the three that covers the whole exam, trains its format, makes the empty bars move, and stays honest about what a short test can tell. Its cost is content, and content is what this project's agent pipeline (Sonnet drafts, Opus review, `oknos validate`, shipped voices) already makes well.

### 6.1 The decisions inside it

- **One engine.** A level test is a mock with a blueprint of `"kind": "level"` (`exams/level-a1.json`, `level-a2.json`, `level-b1.json`), whose units and tasks map to the real exam's task ids where the format is the same. The mock runner, its clock and its result page serve both, with three additions: corrective feedback per question after a part is handed in, a result that names the borderline parts, and "early try" framing before the level is reached.
- **The official papers are mocks, not level tests.** When the other session's module has put official papers on the machine, the Exam screen lists them first under *Mock exams*, marked as official. They are the closest thing to the real exam there is (that a mock predicts the result is plausible but not shown, §3.7), and each can be a first sight only once, so the screen and the plan **keep at least two unseen for the last six weeks before a booked exam** and suggest the original mocks and level tests before that.
- **Original material for everyone else.** Forms are original and modelled on the *anatomy* of the official papers (parts, task types, item counts, text lengths, rubric wording in Greek), never on their texts or questions.
- **History is learnable early.** The history unit is 20 points of facts in A2 Greek, from a 17-page official syllabus: the most predictable points of the exam (SPEC §1.3). An original history question bank, written from the syllabus's facts (facts are not protected; the syllabus's own wording is not copied), is the single biggest step towards an A2 + history readiness number.

### 6.2 How a form is built and reviewed

Each level has a **form specification** (`content/open/level-tests/spec-<level>.json`) that every form, shipped or agent-written, must meet:

- parts, tasks, task types, question counts and points, as in the tables of §5;
- text lengths per task (A1 notices 10–30 words; A2 notices 20–50 and dialogue 120–160; B1 texts 150–200, listening 300 and 350–400), and audio length;
- vocabulary: at least 95% of the running words of every text in the level's word list or taught by that level's chapters (checked against the book's `words-a1|a2|b1.json` and chapter word blocks), names and glossed words aside;
- grammar: only structures the level's chapters teach (the B1 form draws on `beyond_a2`);
- topics: a spread over the level's situations (no two forms on the same situation in the same part);
- the rubric in the exam's own Greek wording;
- keys: exactly one defensible answer per question; distractors plausible and wrong for a reason a reviewer can state;
- each part opens with its easiest task (easier starts lower anxiety, §3.7), and every question has a one-line explanation for the feedback.

The pipeline is the book's (`write-chapter`, `docs/LESSONS.md`), already shown to catch about 7 Greek and 7 teaching faults per chapter that the drafter missed:

1. **Draft** (Sonnet subagent) from the specification and the book's word lists.
2. **Blind solve** (Opus): the reviewer answers every question without the key; any disagreement with the key is a fault to fix or an item to replace.
3. **Review** (Opus) for Greek, level, distractors and topic spread, with a review note per form, as for the chapters.
4. **Validate** (`oknos validate`, extended): counts, lengths, vocabulary share, one answer per question, no item or text shared with another form or with practice content, audio present.
5. **Voice** with the shipped Chirp 3 HD voices (`scripts/ship_voice.py`), two voices for dialogues.
6. **Balance check across forms:** the same task order, text lengths within 10% of each other, the vocabulary share and sentence length within a set band. With one learner per install, forms cannot be equated statistically (that needs many test-takers); the specification is how they are kept parallel, and the borderline band is how the remaining difference is respected.

An agent-written form (R3) goes through steps 1, 2, 4 and 5 in one Coach run (`level-test` action), with the same specification, into `learner/generated/level-tests/`, and is marked as written for this learner.

### 6.3 The order of work

The maintainer is at lesson 8 and reads about one lesson a day, so lesson 12, and the A1 test, is about five days away. The order follows that.

| Step | What | Size | Why now |
|---|---|---|---|
| 1 | **The screen and the next step** (§7): `src/oknos/nextstep.py` (rules, reasons, each with a test), the Exam screen reordered, every readiness row's "what would change it", "Practise exam tasks" replaced by per-unit sets of unseen exam-format items at level, the dead-end "Mock exams" button replaced | M | Fixes R4 with today's data; nothing else depends on it |
| 2 | **Level-test engine:** `"kind": "level"` blueprints, the mock runner taking them, the result page with parts, ranges and borderline, "early try" framing, `level_tests` in the report (`report_version` 5), the road on the screen | M | Needed before any form can be taken |
| 3 | **A1 form 1**, then forms 2–3 (spec, draft, blind solve, review, validate, voice) | M | The maintainer reaches lesson 12 in about five days |
| 4 | **Open A2 + history practice bank**: history (original questions from the syllabus's facts, about 60), listening (about 20), reading (about 20), so every unit can show a number before the A2 test | L | The bars cannot move without it (§1.2) |
| 5 | **A2 forms 1–3** | L | Needed by lesson 24, about three weeks away at today's pace |
| 6 | **"Ask for another form"**: the `level-test` skill (or a mode of `mock-exam`), the Coach action, validation of learner forms | M | R3; after the shipped forms show what a good form is |
| 7 | **B1 forms 1–3** | L | Only if B1 becomes the target; can wait |
| 8 | **Official mocks on the screen**: list the other session's official papers first, the "keep two unseen" rule in the next step and the plan | S | When that module lands |
| 9 | **Plan and coach:** the `plan` skill uses level tests as milestones; `coach` and `daily-prep` write for the weakest part; home's exam tile shows the next step | S | After 2 and 3 |

Steps 1 and 2 can be built in parallel by two sessions (different files). Step 3 can start as soon as the specification is agreed, before step 2 lands.

### 6.4 How it is built (2026-12-05)

- **A level blueprint** is `exams/level-a1.json`, `level-a2.json`, `level-b1.json` with `"kind": "level"`, `"after_stage"` (the book stage it closes: `lesson-12`, `lesson-24`, `b1-bridge`) and, for A2 and B1, `"exam"` (the real exam whose verdict its result also shows). `exams.load_blueprints()` still returns the real exams only; `exams.load_blueprints(levels=True)` and `exams.find(id)` include the levels.
- **The later courses (2026-12-08).** A level blueprint may name its stage per course in `"after_stages"`: `level-b1.json` closes `b1-bridge` in the book and `b1-13` in Oknos B1 (`{"oknos-b1": "b1-13"}`), so the B1 forms serve both; `exams/level-b2.json` (the B2 exam's five parts, each out of 20, about half length: 39 scored questions, 103 minutes) closes `b2-13` of Oknos B2, with three forms. The road (`levels.view`) shows only the tests of the learner's active course: those whose stage is in it or whose level it teaches (the book A1–B1, Oknos B1 the B1 test, Oknos B2 the B2 test); without a course, those of the exams the learner tracks. The next step's rule 4 takes a course's own level even above the target exam's (a learner in Oknos B2 aiming at A2 + history still gets the B2 test at the end).
- **A level task `accepts` the real exam's tasks** of the same format. The A2 and B1 forms' items carry the real tags (`a2ltr.reading.notices_tf`, `b1keg.listening.notes`), so their first attempts and the coach's marks count for readiness with no change to `readiness.py`; the A1 form's items carry the level's own tags (`lt-a1.*`), since no exam is at A1.
- **The forms ride on the official papers' mechanism** (`docs/OFFICIAL-PAPERS.md`): an open pack `content/open/level-tests/` with `"mock_only": true`, whose `mocks/<form>.json` are mock definitions with a level blueprint. Its items are never served as practice until their form is taken, and then come back only as reviews.
- **`src/oknos/levels.py`** turns the mock runs of a level into the road: forms, the latest result per part across forms, the band of ±1 binomial standard error at the line (`secure`, `close_above`, `close_below`, `below`), passed or not, and whether it was an early try.
- **`src/oknos/nextstep.py`** applies the rules of §7.2 in order and returns one step with its reason and the row it changes; `/api/exam` and `oknos report` use it (the home's exam tile not yet).

**Built on 2026-12-05:** step 1 (the screen, the next step, "what would change it", per-unit exam practice), step 2 without its per-question feedback after a part, and step 3's first form (A1 form 1: drafted by Sonnet; an Opus blind solve agreed with all 31 keys but found 7 questions with a second defensible answer or a broken text; 17 Greek and 8 key or teaching fixes, `content/open/level-tests/review/a1-form-1.md`). **Built later the same day** (the maintainer: "yes, all"): every remaining step of §6.3. Corrective feedback per question after a part; the offer to count a level's lessons done after an early pass; the next step on the home's exam tile; "ask for another form" (the `level-test` skill and Coach action); the official papers' keep-two rule; the plan and coach skills; the open history bank (`content/open/open-a2-history/`) and A2 listening and reading practice (`content/open/open-a2-tasks/`); three forms per level. Every piece of content was drafted by Sonnet and solved blind and reviewed by Opus, one review note each:

| Content | Questions | Blind solve before fixes | Fixes (Greek / key or teaching) | Main faults found |
|---|---:|---|---|---|
| A1 forms 1–3 | 31 each | all keys right | 17/8, 9/12, 12/12 | statements a notice alone could not decide; untaught grammar (να + subjunctive, impersonal έχει, 3rd-person futures); places listed in the dialogues' order |
| A2 forms 1–3 | 46 each | all keys right | 14/12, 17/19, 12/20 | history repeating the open bank; texts repeating the practice pack and lesson 16; syllabus runs copied |
| B1 forms 1–3 | 36 each | all keys right | 7/14, 9/7, 4/9 | table cells refusing natural variants; a distractor defensible by sense; gap keys that swapped by grammar, so the passive was not tested; a trap on a difference the book never teaches (δάσκαλος/καθηγητής) |
| History bank | 120 | 120/120 | 4 Greek; 11 ambiguous items; 67 rewordings | 35 of 60 matching sentences copied runs of 5–13 words from the syllabus |
| A2 practice | 114 | 114/114 | 10/10 | articles that gave a listening gap away |

**The lesson:** in every piece the drafter's keys were right, and yet every piece had questions a learner could answer without the skill, or defend another answer to, and the history bank copied the syllabus. The independent blind solve and review are not optional.

## 7. The Exam screen

![The proposed Exam screen (mockup)](exam-and-level-tests/proposed-exam-screen.png)

*A mockup of direction B, for a learner at lesson 14 who passed the A1 test with listening close to the line. At the bottom, the same card as it would read for the maintainer today, at lesson 8. The source is [`mockup.html`](exam-and-level-tests/mockup.html), in the Defter tokens; it is a picture, not app code.*

### 7.1 Order, top to bottom

1. **The next step**: one sheet with the Aegean edge (the screen's one panel, as Koç's suggestion on the Coach screen): *what* (one line, with its time), *why* (two sentences at most, naming the evidence), the one primary button, and a quiet "not now" that names the alternative. Every next step says which row of the screen it will change.
2. **The road**: A1, A2, B1 in three columns divided by hairlines, each with its test's state (not taken, early try, passed with a date, close to the line in a part), its forms, and a button. "You are here" follows the book's current lesson. B1 says plainly whether the target exam needs it.
3. **Would you pass today?**: the existing readiness in the table look (rows on hairlines, numbers in figures of one width, the state as a dot and words), with a new last column, **what would change it**: for a row without a number, how many first tries or marks it still needs and the action that gives them; for a row with a number, the one thing that would narrow the range or lift it. Then the verdict in a sentence, and, before the exam level is reached, the sentence that this is expected.
4. **Mock exams** and **Plan and dates**, side by side: the official papers on this computer first (with the "keep two unseen" line), the original mocks, "ask for another"; the next announced dates, the pace, the plan link.
5. Below the fold, folded: each unit's details and coverage (today's "Details for each part"), exam technique, the legal line. Technique also appears on the start page of each mock and test part, where it is used.

The A2+/B1 switch stays at the top right. What changes with it is the road's emphasis and the readiness table; the next step always follows the target exam in the profile.

### 7.2 How the next step is chosen

A fixed list of rules, checked in order; the first that applies is the next step. Deterministic, so it can be tested and explained, and the same on a phone, on the home screen's exam tile and in `oknos report` (so the coach says the same thing). No agent is needed to choose it.

| # | When | Next step | Why it says |
|---|---|---|---|
| 1 | A mock or level-test part is open | Continue it (time left) | The clock is running |
| 2 | Writing or speaking from a test or mock waits for marks | Have them marked (Coach run) | Two rows wait for these marks |
| 3 | An exam is booked or registration is open, it is ≤ 8 weeks away, and no full mock in the last 3 weeks | The next mock (official if one is unseen and ≤ 6 weeks, else original) | Timed, whole-exam evidence is what is missing |
| 4 | The current lesson is past a level's end (12, 24, the bridge), and that level's test is not taken | The level test, part by part | The level is finished; the test shows what is in place |
| 5 | A level test part is below or close to its line, and less than 2 weeks of practice have passed since | Practice of that part's tasks at that level (a set of about 12 minutes); after a week or more, the same part from another form | The weakest part decides both exams (B1 directly; A2 + history allows one) |
| 6 | The learner is below the exam's level (before lesson 13 for A2 + history) | **Read the next chapter**, with "try the level test early" as the secondary action | The book is the exam preparation now; a score cannot be measured yet |
| 7 | A unit has no number | Its smallest set of unseen exam-format items at level that would give it one (or, for writing and speaking, one piece to be marked) | The row then gets a number |
| 8 | A unit is below or unclear | Practice of the unit with the most points to gain per minute (points below the line × the unit's weight; history first when tied, as the most learnable) | Gap analysis: practise where the points are |
| 9 | Otherwise | The next chapter, or today's session | Keep going |

Rules 5, 7 and 8 serve **unseen exam-tagged items at the exam's level**, the only practice that counts as evidence. When there are none left, the next step says so and offers "ask the coach for more" (a Coach run), never a session of items that cannot move the row. This replaces today's "Practise exam tasks".

Two rules keep the screen from nagging: a next step dismissed with "not now" is not shown again that day, and rule 6 never shows anything exam-shaped as the primary action before the level is reached.

### 7.3 The result of a level test

One sheet per test: each part's points with a range (± one standard error, §3.6), its state in words (*in place*, *close to the line*, *not yet*), and for the parts not yet in place, the tasks that cost the most and one link to practise them. Then the A2 + history or B1 verdict where the test has that exam's parts, a line that a short test is a diagnostic and not a promise (Cambridge's own wording for its practice tests, §3.7), and, if the level was passed early, the offer to mark its lessons done. Writing and speaking show "waiting for the coach" until marked, then the mark with its criteria. Optionally, before a test the learner guesses their score; the result shows the guess beside it, as calibration practice (§3.9), never as evidence.

## 8. Decisions for the maintainer

**Decided 2026-12-05:** the maintainer took every recommendation below ("go as you think is right").

| # | Question | Options | My recommendation |
|---|---|---|---|
| 1 | Direction | A, B or C (§5) | **B** |
| 2 | The level test's pass line | (a) the target exam's own rule at that level; (b) **60% in every part**; (c) 70% in every part | **(b)**: the rule of Ελληνομάθεια, Goethe and DELE alike, and stricter than A2 + history's, so passing leaves a margin. It is a convention, not a finding (§3.6) |
| 3 | When a level test is passed early | (a) nothing changes; (b) **offer to mark the level's lessons done** (their words then come as reviews and extras); (c) mark them done | **(b)** |
| 4 | Writing and speaking in the A1 test | (a) **part of the test, marked by the coach**; (b) optional extras | **(a)**, as 40% of the exam; the result says "waiting for the coach" until marked |
| 5 | Length | (a) **half the exam (§5)**; (b) the full exam's length | **(a)**: fits one part a day; the official and original mocks give full length later |
| 6 | Retakes | (a) **any time, with "wait a week and practise first" shown, not enforced**; (b) a 2-week wait as Busuu does | **(a)**, since the tests are optional and never block; the evidence (§3.2, §3.7) is shown as advice |
| 7 | Official papers | (a) **keep two unseen for the last six weeks**; (b) use them as they come | **(a)** |
| 8 | Where B1 sits | (a) **on the road, marked "only if you aim for B1"**; (b) hidden until the target is B1 | **(a)** |

## 9. Risks and open questions

- **Content quality is the whole game.** A wrong key in a test is worse than in practice: no feedback until the end, and it misleads the verdict. The blind solve by a second model is the main defence; the ⚑ flag on the result page is the second.
- **Forms are kept parallel by specification, not by statistics.** Two forms can differ in difficulty by a few points. The borderline band and "take the same part of another form" are the answer; a claim of exact equivalence is not made.
- **Self-assessment and practice scores tend to run optimistic** (§3.9). The screen never shows a level as reached on practice alone, only on a test taken as a test.
- **Speaking without a partner.** The exam's role-play is between two candidates; a recording cannot reproduce it. The tests use a role card answered alone, as the mocks do, and the result says the part is an estimate. The voice chat (Codex realtime) could play the partner later.
- **History syllabus:** the 2014 text is the one the ministry links as current; whether it is still the one examined is unconfirmed (research note, 2026-12-05). Questions should cite the syllabus section they come from, so a new syllabus can be checked against them.
- **KEG published its speaking criteria in October 2025** (five criteria, each 1 / 2–3 / 4–5 at A1–B1). Taken into SPEC §1.3b, `exams/b1-keg.json`, `docs/COACHING.md` §10 and the `mark` skill on 2026-12-06.


## References

Checked on 2026-12-05 by two research passes (notes in the session folder, not in the repo). "Second-hand" in §3 marks a figure read in a source that cites the paper, not in the paper.

**Learning and testing research**

- Adesope, O. O., Trevisan, D. A., & Sundararajan, N. (2017). Rethinking the use of tests: A meta-analysis of practice testing. *Review of Educational Research, 87*(3), 659–701. https://doi.org/10.3102/0034654316689306
- Agarwal, P. K. (2019). Retrieval practice & Bloom's taxonomy. *Journal of Educational Psychology, 111*(2), 189–209. https://doi.org/10.1037/edu0000282
- Agarwal, P. K., D'Antonio, L., Roediger, H. L., McDermott, K. B., & McDaniel, M. A. (2014). Classroom-based programs of retrieval practice reduce middle school and high school students' test anxiety. *Journal of Applied Research in Memory and Cognition, 3*(3), 131–139. https://doi.org/10.1016/j.jarmac.2014.07.002
- Bennett, R. E. (2011). Formative assessment: A critical review. *Assessment in Education, 18*(1), 5–25. https://doi.org/10.1080/0969594X.2010.513678
- Black, P., & Wiliam, D. (1998). Assessment and classroom learning. *Assessment in Education, 5*(1), 7–74. https://doi.org/10.1080/0969595980050102
- Bloom, B. S. (1968). Learning for mastery. *Evaluation Comment, 1*(2). ERIC ED053419. https://eric.ed.gov/?id=ED053419
- Briggs, D. C. (2009). *Preparation for college admission exams*. NACAC discussion paper.
- Butler, Y. G. (2024). Self-assessment in second language learning. *Language Teaching, 57*(1), 42–56. https://doi.org/10.1017/S0261444822000489
- Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks. *Psychological Bulletin, 132*(3), 354–380. https://doi.org/10.1037/0033-2909.132.3.354
- Cepeda, N. J., Vul, E., Rohrer, D., Wixted, J. T., & Pashler, H. (2008). Spacing effects in learning: A temporal ridgeline of optimal retention. *Psychological Science, 19*(11), 1095–1102. https://doi.org/10.1111/j.1467-9280.2008.02209.x
- Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T. (2013). Improving students' learning with effective learning techniques. *Psychological Science in the Public Interest, 14*(1), 4–58. https://doi.org/10.1177/1529100612453266
- Ericsson, K. A., Krampe, R. T., & Tesch-Römer, C. (1993). The role of deliberate practice in the acquisition of expert performance. *Psychological Review, 100*(3), 363–406. https://doi.org/10.1037/0033-295X.100.3.363
- Green, A. (2007). Washback to learning outcomes: A comparative study of IELTS preparation and university pre-sessional language courses. *Assessment in Education, 14*(1), 75–97.
- Hattie, J., & Timperley, H. (2007). The power of feedback. *Review of Educational Research, 77*(1), 81–112. https://doi.org/10.3102/003465430298487
- Hausknecht, J. P., Halpert, J. A., Di Paolo, N. T., & Moriarty Gerrard, M. O. (2007). Retesting in selection: A meta-analysis of coaching and practice effects for tests of cognitive ability. *Journal of Applied Psychology, 92*(2), 373–385. https://doi.org/10.1037/0021-9010.92.2.373
- Kim, S. K., & Webb, S. (2022). The effects of spaced practice on second language learning: A meta-analysis. *Language Learning, 72*(1), 269–319. https://doi.org/10.1111/lang.12479
- Kingston, N., & Nash, B. (2011). Formative assessment: A meta-analysis and a call for research. *Educational Measurement: Issues and Practice, 30*(4), 28–37. https://doi.org/10.1111/j.1745-3992.2011.00220.x
- Kornell, N., Hays, M. J., & Bjork, R. A. (2009). Unsuccessful retrieval attempts enhance subsequent learning. *Journal of Experimental Psychology: Learning, Memory, and Cognition, 35*(4), 989–998. https://doi.org/10.1037/a0015729
- Kruger, J., & Dunning, D. (1999). Unskilled and unaware of it. *Journal of Personality and Social Psychology, 77*(6), 1121–1134. https://doi.org/10.1037/0022-3514.77.6.1121
- Kulik, C.-L. C., & Kulik, J. A. (1987). Mastery testing and student learning: A meta-analysis. *Journal of Educational Technology Systems, 15*(3), 325–345. https://doi.org/10.2190/FG7X-7Q9V-JX8M-RDJP
- Kulik, C.-L. C., Kulik, J. A., & Bangert-Drowns, R. L. (1990). Effectiveness of mastery learning programs: A meta-analysis. *Review of Educational Research, 60*(2), 265–299. https://doi.org/10.3102/00346543060002265
- Kulik, J. A., Kulik, C.-L. C., & Bangert, R. L. (1984). Effects of practice on aptitude and achievement test scores. *American Educational Research Journal, 21*(2), 435–447. https://doi.org/10.3102/00028312021002435
- Li, M., & Zhang, X. (2021). A meta-analysis of self-assessment and language performance in language testing and assessment. *Language Testing, 38*(2), 189–218. https://doi.org/10.1177/0265532220932481
- Macnamara, B. N., Hambrick, D. Z., & Oswald, F. L. (2014). Deliberate practice and performance in music, games, sports, education, and professions. *Psychological Science, 25*(8), 1608–1618. https://doi.org/10.1177/0956797614535810
- McTighe, J., & Seif, E. (n.d.). *A summary of underlying theory and research* (UbD research base). https://www.jaymctighe.com/wp-content/uploads/2011/04/UbD-Research-Base.pdf
- Millman, J., Bishop, C. H., & Ebel, R. (1965). An analysis of test-wiseness. *Educational and Psychological Measurement, 25*(3), 707–726. https://doi.org/10.1177/001316446502500304
- Morris, C. D., Bransford, J. D., & Franks, J. J. (1977). Levels of processing versus transfer appropriate processing. *Journal of Verbal Learning and Verbal Behavior, 16*(5), 519–533. https://doi.org/10.1016/S0022-5371(77)80016-9
- Pan, S. C., & Carpenter, S. K. (2023). Prequestioning and pretesting effects: A review. *Educational Psychology Review, 35*, 97. https://doi.org/10.1007/s10648-023-09814-5
- Pan, S. C., & Rickard, T. C. (2018). Transfer of test-enhanced learning: Meta-analytic review and synthesis. *Psychological Bulletin, 144*(7), 710–756. https://doi.org/10.1037/bul0000151
- Powers, D. E., & Rock, D. A. (1999). Effects of coaching on SAT I: Reasoning test scores. *Journal of Educational Measurement, 36*(2), 93–118. https://doi.org/10.1111/j.1745-3984.1999.tb00549.x
- Richland, L. E., Kornell, N., & Kao, L. S. (2009). The pretesting effect: Do unsuccessful retrieval attempts enhance learning? *Journal of Experimental Psychology: Applied, 15*(3), 243–257. https://doi.org/10.1037/a0016496
- Roediger, H. L., & Karpicke, J. D. (2006). Test-enhanced learning. *Psychological Science, 17*(3), 249–255. https://doi.org/10.1111/j.1467-9280.2006.01693.x
- Ross, S. (1998). Self-assessment in second language testing: A meta-analysis. *Language Testing, 15*(1), 1–20. https://doi.org/10.1177/026553229801500101
- Rowland, C. A. (2014). The effect of testing versus restudy on retention: A meta-analytic review of the testing effect. *Psychological Bulletin, 140*(6), 1432–1463. https://doi.org/10.1037/a0037559
- Slavin, R. E. (1987). Mastery learning reconsidered. *Review of Educational Research, 57*(2), 175–213. https://doi.org/10.3102/00346543057002175
- St. Hilaire, K. J., Chan, J. C. K., & Ahn, D. (2024). Guessing as a learning intervention: A meta-analytic review of the prequestion effect. *Psychonomic Bulletin & Review, 31*, 411–441. https://doi.org/10.3758/s13423-023-02353-8
- von der Embse, N., Jester, D., Roy, D., & Post, J. (2018). Test anxiety effects, predictors, and correlates: A 30-year meta-analytic review. *Journal of Affective Disorders, 227*, 483–493. https://doi.org/10.1016/j.jad.2017.11.048
- Wiggins, G., & McTighe, J. (1998; 2nd ed. 2005). *Understanding by Design*. ASCD.
- Wisniewski, B., Zierer, K., & Hattie, J. (2020). The power of feedback revisited. *Frontiers in Psychology, 10*, 3087. https://doi.org/10.3389/fpsyg.2019.03087
- Yang, C., Li, J., Zhao, W., Luo, L., & Shanks, D. R. (2023). Do practice tests (quizzes) reduce or provoke test anxiety? *Educational Psychology Review, 35*, 87. https://doi.org/10.1007/s10648-023-09801-w
- Yang, C., Luo, L., Vadillo, M. A., Yu, R., & Shanks, D. R. (2021). Testing (quizzing) boosts classroom learning. *Psychological Bulletin, 147*(4), 399–435. https://doi.org/10.1037/bul0000309

**Measurement and standard setting**

- AERA, APA, & NCME (2014). *Standards for educational and psychological testing*. Standard 2.14.
- ALTE (2011). *Manual for language test development and examining: For use with the CEFR*. Council of Europe. https://rm.coe.int/1680667a2b
- Angoff, W. H. (1971). Scales, norms, and equivalent scores. In R. L. Thorndike (Ed.), *Educational measurement* (2nd ed., pp. 508–600). ACE.
- Brown, L. D., Cai, T. T., & DasGupta, A. (2001). Interval estimation for a binomial proportion. *Statistical Science, 16*(2), 101–133. https://doi.org/10.1214/ss/1009213286
- Brown, W. (1910). Some experimental results in the correlation of mental abilities. *British Journal of Psychology, 3*, 296–322.
- Cizek, G. J., & Bunch, M. B. (2007). *Standard setting: A guide to establishing and evaluating performance standards on tests*. Sage.
- Council of Europe (2009). *Relating language examinations to the CEFR: A manual*. https://rm.coe.int/1680667a2d
- Emons, W. H. M., Sijtsma, K., & Meijer, R. R. (2007). On the consistency of individual classification using short scales. *Psychological Methods, 12*(1), 105–120. https://doi.org/10.1037/1082-989X.12.1.105
- Spearman, C. (1910). Correlation calculated from faulty data. *British Journal of Psychology, 3*, 271–295.
- Wilson, E. B. (1927). Probable inference, the law of succession, and statistical inference. *JASA, 22*(158), 209–212. https://doi.org/10.1080/01621459.1927.10502953

**The exams and the CEFR**

- ΚΕΓ, Ελληνομάθεια exam guide (2022): https://www.greek-language.gr/certification/sites/greeklanguage.gr.certification/files/odigos_ell_2022.pdf
- ΚΕΓ, B1 structure table: https://www.greek-language.gr/certification/sites/greeklanguage.gr.certification/files/b1_0.pdf
- ΚΕΓ, B1 writing criteria: https://www.greek-language.gr/certification/sites/greeklanguage.gr.certification/files/kritiria_gia_tin_axiologisi_paragogis_graptoy_logoy_epipedoy_v1.pdf
- ΚΕΓ, speaking criteria (October 2025): https://www.greek-language.gr/certification/sites/greeklanguage.gr.certification/files/axiologisi_ppl_october_2025/general_criteria.docx
- ΚΕΓ, B1 sample papers: https://www.greek-language.gr/certification/node/142.html ; B1 level: https://www.greek-language.gr/certification/node/99.html ; machine marking from October 2026: https://www.greek-language.gr/certification/news/show.html?id=97
- ΚΥΑ 140304/Κ1/2021 (ΦΕΚ Β' 5125), the A2 + history exam: https://gsvetlly.minedu.gov.gr/publications/docs2023/KYA_ELLINOMATHIAS_2021.pdf
- Ministry of Education, A2 + history exam page and past papers: https://gsvetlly.minedu.gov.gr/ellinomatheia ; history syllabus: https://gsvetlly.minedu.gov.gr/publications/ellinomatheia/ylh_ellinikis_istorias_politismou.pdf
- Council of Europe (2001). CEFR self-assessment grid, Europass copy: https://europass.europa.eu/system/files/2020-05/CEFR%20self-assessment%20grid%20EN.pdf ; Companion Volume (2020): https://rm.coe.int/common-european-framework-of-reference-for-languages-learning-teaching/16809ea0d4

**How test providers present practice results**

- Cambridge English, converting practice test scores: https://www.cambridgeenglish.org/images/210434-converting-practice-test-scores-to-cambridge-english-scale-scores.pdf
- Duolingo English Test, guide (2026): https://englishtest-static.duolingo.com/media/resources/test-taker-guide/DET%20Guide%20EN.pdf ; practice test changes (2023): https://blog.englishtest.duolingo.com/3-ways-we-improved-the-det-practice-test
- ETS, TOEFL Practice Online FAQ: https://www.ets.org/s/toefl/pdf/toefl_tpo_faq.pdf ; Gu & Xi (2015), RM-15-09: https://www.ets.org/research/policy_research_reports/publications/report/2015/jvgm.html ; Ling, Powers & Adler (2014), RR-14-09: https://www.ets.org/research/policy_research_reports/publications/report/2014/jsip.html
- IDP, IELTS Progress Check: https://ielts.idp.com/prepare/article-prepare-for-ielts-with-ielts-progress-check
- Goethe-Institut, B1 exam training: https://www.goethe.de/en/spr/prf/ueb/pb1.html ; Instituto Cervantes, DELE B1 guide: https://agenda.cervantes.es/sites/default/files/guia_examen_dele_b1_1.pdf
- Busuu, placement test: https://help.busuu.com/hc/en-us/articles/16526383831569-What-is-a-Placement-Test ; certificates: https://help.busuu.com/hc/en-us/articles/16560004907793-I-have-not-received-my-Certificate ; Babbel, placement quiz: https://support.babbel.com/hc/articles/20202703767442
