# Changelog

What changed in Oknos, release by release. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html): while the version starts with 0, a minor release (0.5 → 0.6) can change how things work, and a patch release (0.5.0 → 0.5.1) only fixes. How a release is made: [docs/DEVELOPING.md](docs/DEVELOPING.md#making-a-release).

Every change lands on `main` as a commit with its reasons; this file is the short version. The milestones before 0.5.0 were never released as versions: they are listed by date, from the git history and `AGENTS.md`.

## [Unreleased]

## [0.9.0] - 2026-12-20

The quest release. Quest mode is new: the book as a sea map, each level an island, each lesson a quest of eight activities, so you can see what is left for 100% and what you have already finished. Lesson rings now count what you have learned rather than what you answered right once, and the Podcast screen keeps one course panel on both its tabs, with your own reviews listed and mapped to the lessons they cover.

### Added

- **Quest mode** opens from the menu (under Progress; on a phone, under More beside Progress) and from a card at the top of Progress. Choose a course and an island to see its lessons, inspect the eight activities and find what remains for 100%. Finish the chapter, its dialogues, practice and the lesson podcast wherever available. Finished quests stay finished. The rope tracks longer-term recall separately. Play a whole dialogue in Quest or the chapter reader, or mark earlier listens yourself. The verb panel counts answers at each study level.

### Changed

- **Podcast now lists recordings in Your own reviews.** Reviews covering your current lesson come first. Each recording shows the lessons it covers. Pick one to open its episode, or narrow the list to Daily or Weekly. On a phone, tap Choose review. Switch to Lessons for the course tree and Back to current lesson.

- **Lesson rings show what you have learned.** A lesson's ring, its checkmark and "N of M words and forms learned" now count the words and forms you have learned (secure or known, as Words counts them), not those answered right once; the check appears only when all of them are learned, so a ring may stay short of full after you have moved on. The next lesson still opens as before (80% answered right, or the lesson check), and a lesson you have reached never closes again. On the Book screen, a lesson passed but not fully learned reads "Done · N% learned".

### Fixed

- **The Book screen opens again.** The Podcast change above left the Book's lesson panel asking for a lesson's reviews the old way, so the screen stopped with an error. It works again, and "Listen to the lesson" shows how many of your own reviews cover the lesson, as before; a test checks every such call (`tests/test_front_end.py`).

- **The demo learner's week looks real.** Its first tries at the exam-format tasks were all answered on the day it was made, at 40 seconds each, so the public demo and the README's pictures showed about 650 minutes this week against a plan of 120. They are now spread over its past study days, a short session each evening at 6 to 30 seconds an answer: about 20 minutes a day, 121 this week (`scripts/demo_learner.py`).

## [0.8.0] - 2026-12-12

The redesign release. Every screen you study from now follows the course: the Book, Podcast, Words and Verbs screens show the same tree of courses, levels and lessons, and you can look into any course without switching to it. Practise asks what you want before it starts, Verbs has a speaker on every form and the book's full tables, Progress lets you explore a week day by day, and Podcast knows what you have listened to, on the phone and the computer alike, with your own reviews beside the lessons they rehearse. Practise, Words, Verbs and Podcast were redesigned and built by a designer model (Codex, gpt-6.3-astra) from the learner's own complaints, then tested screen by screen.

### Changed

- **The Book screen is one course navigator.** Every course (the Oknos book, Oknos B1, Oknos B2, the shorter open course) is on the Book screen as a tree of courses, levels and lessons that fold and unfold, the current level too, with "Collapse all" and "Back to current lesson". The lesson you pick sits beside the list (on a phone, above it) with its next step, goal, pictures and progress. Looking at another course changes nothing: its chapters open as a read-only preview, and only "Study this course" switches. `?book` and `?lesson=` links keep working.
- **Practise: choose, then start.** Pick a level or a lesson, then a quick round or a timed activity (words, verbs, reading, listening, your mistakes); only choices that have something in them appear, and no question shows until you press Start. A quick round still gives feedback in place and ends with a retry of exactly the ones you missed; "Show answer" counts as needing another try, never as right. Practise never ends empty: with nothing due and nothing missed, "My mistakes and reviews" goes over what you have seen before, and with nothing at all to practise the screen says which chapter opens the first exercises.
- **Words, by lesson.** Browse the course's tree or a level, or search Greek or meanings (accents and final sigma do not matter, so γιατρος finds ο/η γιατρός), and hear each word. The extra practice pool has its own heading and no longer swells a lesson's count. A word opens its details in place; before practising, you see the exact words and confirm.
- **Verbs, redesigned.** Choose a verb from the course → level → lesson tree (each verb under the lesson that opens it) or search by verb, meaning or form; then one tense at a time, a row per person with the pronoun, the form, its state and a speaker, fitting the phone. The learned-forms count is shown in full. The forms the book teaches in a table show even where no practice card has them yet ("From the book"), kept only where the practice cards confirm them, so no form is ever made up. Practising shows the forms first and starts only on your yes.
- **Progress, to explore.** This week or last week at the top: minutes, answers and the share right, then a button per day with its bar; a day shows what you did, "reading only", "no study" or nothing yet. Beside it, **Missed most** practises exactly the items it shows. Then your current lesson and its next step, and the evidence folded into rows: reviews coming, words and verbs, right answers by area, exam readiness, and all time. The six-month calendar and the week-by-week chart are under "Compare weeks".
- **"Learned" is one number:** words learned are those secure or known (a review interval of six days or more) on Home, Words and Progress alike; before, Home and Progress counted every word answered once.
- **Podcast uses the same course tree, and knows what you have listened to.** Only lessons with an episode or a review are listed. Each episode opens beside the tree with Play or Resume and its text. Every episode is Listened, In progress or Unplayed, with "Mark listened" and "Mark unplayed" (with Undo); this is kept in the app's database, so the phone and the computer agree. Playing an episode to its end marks it listened; jumping to the end does not. Listening never counts as practice.
- **Your own reviews sit beside the lessons they cover.** A daily or weekly review shows under every lesson whose words it rehearses, the tree says how many a lesson has, and a "Your own reviews" tab lists them all, newest first, with Daily and Weekly filters and a link to each lesson (each on its own row on a phone). The link comes from the words the episode really uses: `oknos podcast material` names each word's lesson, the script lists the words it uses (`items`), and `oknos podcast covers <id> --write` turns them into `covers`; a scheduled prep does this itself. For older reviews, `oknos podcast covers all --backfill --write` links only what is certain.

### Fixed

- **Podcast finds older recordings.** Episodes and review links using the old book ID now match their lessons. A local draft without audio leaves the shipped recording available. Courses without recordings stay out of Podcast.
- **No more windows flashing during a scheduled prep.** On Windows, every ffmpeg call of a podcast or voice render opened a console window for a moment, because a scheduled run has no window of its own to lend it; ffmpeg and `claude --version` now start hidden.

## [0.7.0] - 2026-12-09

The courses release. After the Oknos book come two new courses, Oknos B1 and Oknos B2, each with its level test, and the book gets extra A1–A2 practice and three short history chapters. All of it comes with recorded Greek, a podcast episode per chapter and pictures. Around it: agent runs at about half the cost, what your agents cost in Settings, OpenCode as a fifth agent, and fixes for phones.

### Added

- **Extra A1–A2 practice for the Oknos book** (`content/open/oknos-book-extra`, CC BY-SA 4.0):
  - **What it adds:** 601 items in 20 of the book's lessons. That is 332 new words; small grammar points the book left out (ordinals, months and dates, numbers past 100, question words, negation, εδώ και); and A2 + history exam practice (37 listening items, the history units, a reading gap text).
  - **How the items reach the learner:** each joins its lesson through its `stage:` topic, and the book itself is unchanged.
  - **How it was made:** in the Greek_Helper workshop from a comparison with four A1–A2 coursebooks (Sonnet drafts, Opus review). Overlap with them: at most 0.18% six-word runs, and no eight-word runs.
- **Optional stages:** a stage may be `optional`. It never blocks the next one; it shows as "Optional" on the Book screen once reached, and its items join practice once its chapter is read. The book gets three, each a short A2 history chapter: after lesson 19, after lesson 22 and after lesson 23.
- **Two new courses, Oknos B1 and Oknos B2** (`content/open/oknos-b1`, `content/open/oknos-b2`, `curricula/oknos-b1.json`, `curricula/oknos-b2.json`, CC BY-SA 4.0): 13 chapters each, with their words, verb forms and exam-format tasks.
  - **How they were made:** in a separate workshop from the B1 and B2 syllabi and the Centre for the Greek Language's programme: a golden chapter, Sonnet drafts, an Opus review of every chapter.
  - **Overlap check:** against every source text, six-word runs came to 0.24% for B1 and 0.06% for B2, and the only eight-word runs are letter lists, a noun paradigm and the Easter greetings.
  - **How a learner reaches them:** each continues the course before it (`after`): B1 after the Oknos book, B2 after B1. Neither is ever the default course. The Book screen's last card offers the next course, first once every lesson is done, and Settings → Course switches either way.
- **Level tests for Oknos B1 and Oknos B2:** a new B2 level test (`exams/level-b2.json`: the B2 exam's five parts at about half length, 39 scored questions) with three forms in `content/open/level-tests/` (drafted by Sonnet, solved blind and reviewed by Opus, `review/b2-form-*.md`), and the B1 test now also closes the Oknos B1 course at b1-13 (a level blueprint may name its stage per course, `after_stages`). The Exam screen's road shows the tests of the active course, and at a course's end its test is the next step.
- **B2 as a level and Ελληνομάθεια B2 as an exam** (`exams/b2-keg.json`): five units of 20 points, 13 tasks, pass with 12 of 20 in every unit. The split of the speaking points (4/8/8) is not published, so it is marked as an estimate. What B2 adds over B1 is written `beyond_b1` and counts like B1's `beyond_a2`. A blueprint unit may now be `grammar` (B2's use of language). The Exam screen, readiness, the plan and the official papers count B2 only for a learner who aims at it (`target_exam: b2-keg`) or studies its course; everyone else keeps A2 + history and B1 side by side.
- **A new task type, `odd_word`:** find the extra word. Each line has one word too many, and the learner taps it; it is scored per line, and when the same word stands twice in a line, either one counts. This is B2's use-of-language task.
- **Pictures for the new courses:** Oknos B1, Oknos B2 and the extra pack now have word pictures (53, 55 and 118; only words that can be drawn, abstract words are left without) and one scene per chapter on its dialogue (29, the history chapters included), in the house style with natural hair colours. They were made with an image model through Codex and reviewed by Claude Code, hands and arms included. The people of these scenes are in `docs/brand/CHARACTERS.md`. θεά (goddess) has no picture: pictures are found by the word without accents, and it would have replaced θέα (view) in the book.
- **Shipped podcast episodes for the new courses:** Oknos B1 and Oknos B2 (13 episodes each) and the book's three history chapters now come with a podcast episode in Turkish (29 episodes, 12–16 minutes each, Google Chirp 3 HD, `content/open-podcasts/`). `scripts/ship_podcasts.py` ships the B1 and B2 courses' chapter episodes too.
- **Shipped clips for the new content:** the Oknos B1, B2 and extra packs and the B2 level test now come with recorded Greek (7,828 clips, Google Chirp 3 HD, `content/open-voice/`), so they no longer fall back to the browser's voice.

- **What your agents cost** (Settings → This computer, `oknos usage`, `GET /api/usage`): every agent run (scheduled, from the Coach screen, offered in the chat) and every chat turn leaves one line in `learner/usage.jsonl`: when, what, which agent and model, seconds, tokens in, out and cached, the cost and the quota meter before and after. Claude Code's dollars are its own figure at API prices (on Pro or Max nothing is billed per token), Codex's our estimate from its tokens, Copilot's its AI credits; the voice chat's own count is read in. The view sums it this week, over 30 days and per day on average, by kind of work, by agent and model, week by week and day by day. The runs already on disk are added from their logs once; those logged as plain text before 2 December get a cost estimated from their minutes, and say so. Nothing leaves the computer.
- `docs/AGENT-PLANS.md`: what a free (and the cheapest) plan of Claude Code, Codex, Antigravity and GitHub Copilot can do for Oknos, from the measured runs and the vendors' own pages, and which work could run with no agent at all.
- **OpenCode, a fifth agent** for the chat and the Coach screen's runs (Settings → Agents, `docs/DEVELOPING.md` "OpenCode"). It runs on OpenCode's free models with no account and no key: `opencode/hy4-flash-free` by default, chosen as `opencode.model`; at a free model's limit, which comes and goes, the chat tries the other free one once and a run goes on in the same session. The chat only reads; a run may write only in the learner folder and `content/private/`, has no shell (the app does the `oknos` steps) and is checked with `git status` afterwards; scheduled runs never use it unless named. Every call gets its own private OpenCode server and rules for that call only, and no API key from the environment. What it spends is counted per step (free models as "free model"). The probes behind each rule are in `docs/design/OPENCODE.md`.
- `oknos podcast material next`: which personal episode is due tomorrow (a daily one Monday to Friday, the weekly one on Saturday, a missed weekly one on Sunday), decided by the app from the profile and the weekday instead of by the agent.

### Changed

- **Agent runs cost about half and take about half as long** (`docs/AGENT-PLANS.md`, "What was changed to cut the cost"). The app now does the routine steps around every run, Claude Code's too: it gives the agent `oknos report --for <skill>` (only the sections that skill reads), decides which parts of a daily prep are due and starts no agent when none is, validates with one round of fixes in the same conversation, then reloads, builds the voice, renders a new episode within the free quotas and prunes. Runs get only the tools they use and think at medium effort, and use **Sonnet 5.5 by default** (`runs.model` in Settings → Agents; Haiku 5.5 for the exam-dates check): on the same day's record a daily prep took 1.7 minutes and $0.70 API-equivalent on Sonnet against 31 minutes and $11.88 before, and a blind review ranked its exercises above Opus's and Haiku's. Models are asked for by full name, because Claude Code's aliases still mean Sonnet 5 and Haiku 4.5. The scheduled exam-dates check starts its agent only when an official page changed, or every five weeks. Two switches give the old way back: `runs.app_steps` and `runs.watch_gate`.
- `AGENTS.md`'s "Current state" (58 KB) moved to `docs/STATE.md`, so agent sessions and runs no longer read it on every turn; `AGENTS.md` keeps a short summary.
- A run with the old way switched back on may start only the `oknos` subcommands a skill needs: `uv run oknos:*` had let a daily prep rewrite the tracked schemas.
- `oknos report --only <sections>` prints only those sections, indented, which a headless run can read; `generated_stock` adds `unseen_servable`, the unseen coach items a session can show now, which the daily prep counts against its limit.
- B1 speaking is marked against the Centre for the Greek Language's published criteria (October 2025: five criteria, 1 / 2–3 / 4–5 points each at B1), all but pronunciation, which a transcript cannot show. The blueprint, SPEC, the coaching rules and the `mark` skill say so; how the points split between the parts is still unpublished.

### Fixed

- The Greek keyboard's keys, the words of a find-the-extra-word line, the gap bank's chips, tappable words and the speaker buttons no longer stay lit on a phone after a tap: like the answer options (#1), they light up on hover only with a mouse or trackpad.
- **An option no longer looks chosen before you tap it on a phone.** On iOS Safari the hover look stuck to the spot last tapped, so after an answer the next question's option in that place (often 3 or 4) showed as picked. The hover look of options and choices now applies only with a mouse or trackpad (`@media (hover: hover)`).
- **No more "null" on the Book screen of Oknos B2.** A screen's optional part that was absent (B2 has no next course) was printed as the text "null"; every screen is now drawn through `fill()`, which skips empty parts as `h()` does.
- **The chapter reader draws bold inside italic** (`*θέλω να **έρθετε***`, `***βαθιά** χρώματα*`): such lines showed raw asterisks in 31 explanations of the book, B1 and B2. The reader and `oknos validate` share one parser (`chapters.inline_parts`), and validate now reports markup the reader would show raw. A dialogue's setting takes the same inline markup (`[[ο μανάβης]]` in lesson 11 showed its brackets).
- **The Book screen switches courses both ways.** Its card only offered the next course, so from Oknos B2 there was no way back to B1 or the Oknos book there. A small course picker at the top now lists the whole chain (the Oknos book, Oknos B1, Oknos B2) with the active one marked; the next-course card stays, first once a course is finished. Switching keeps every answer and chapter read.
- **Exams and `runs.model: opus` ask for Opus 5.5 by its full name.** Left to Claude Code's default or the `opus` alias, they ran on Opus 5. A Claude Code too old to know Opus 5.5 (it needs 2.1.280) gets the alias instead of an error, and `oknos health` says to run `claude update`.
- **The chat on Claude Code uses Sonnet 5.5**, asked for by its full name (`claude-sonnet-5-5`, the alias `sonnet` as the fallback): the alias alone still meant Sonnet 5, as the runs had found.
- **A card no longer gives its answer away in the meaning.** Many meanings carry Greek ("gitmek (πήγα, θα πάω)", "seven (7); also written επτά"): asked for πάω, the question said θα πάω. A card now asks and offers the meaning without its Greek parts; the learn card keeps the whole line. It fixes 188 meanings of the books at once.
- **Alphabet cards show the letters and ask the sound.** ι, η, υ, ει and οι all say "i", so "which letters make i?" had five right answers.
- **A gap text keeps its line breaks**, so a headline no longer runs into the first sentence.
- **A host's line that sets up a scene is no longer acted inside it.** Made in one request with the scene's people, it came out muffled and far off; hosts and characters are now made apart.
- `oknos voice build` leaves a service out for the rest of the run once it refuses for lack of credits or a bad key, instead of trying it for every clip; this now also covers ElevenLabs' and Gemini's own "used up" messages, which carry no status code (the 2026-12-07 prep spent its 30 minutes asking a spent ElevenLabs about ~3,000 texts and made no clip), and the services after it fill in only texts with no voice, never a shipped clip; a podcast with Greek inside a Turkish line goes to the next service that can cast it instead of refusing.
- Smaller: the cue of one lesson 2 card asked for the wrong person; the Greek lint read a letter pair such as τσ in a list as a misspelt word.
- **The podcast bar stays at the bottom of the window.** An episode now plays in that one bar on every screen, its own page included, until you close it: the page's Play, skips, speed, parts and script drive the bar. Before, the episode's page had a second player that scrolled out of view, and the bar came and went as you moved between screens.
- Daily prep made a daily episode for a Saturday, and on the next day left the weekend's episode without audio by ending the run while a background render went on. Prep now asks the app which episode is due and renders in the foreground.

## [0.6.0] - 2026-12-05

The exam release. The Exam screen now says what to do next, level tests close each level of the book, the A2 + history exam gets the practice every part needs to reach an estimate, and the official past papers can become timed mocks on the learner's own computer. Around it: keys from the app, Docker, a fourth agent, prep that keeps up with a fast learner, and a guard against web pages reaching the app.

### Added

- **Level tests, and an Exam screen that says what to do.** The Exam screen now opens with one next step: what to do, why, and which row it changes. Before the exam's level it says to read the next chapter, because an exam score cannot be measured yet; after that it points to the exam tasks that would give a part its number, or to the part with the most points to gain. Under it, the road: an optional test at the end of each level of the book (A1 after lesson 12, A2 after lesson 24, B1 after the bridge), in the exam's format at about half its length, one part a day if you like. Take it at the end or earlier as an early try; failing it never holds you back. A part close to its line says so and offers the same part of another form a week later. The A2 and B1 tests count for the exam's readiness. Each readiness row now says what would change it. Three forms ship for each level; when you have taken them all, ask the coach for another. After you hand in a part, "See the answers" shows each question with the right answer and why. Pass a level early and the road offers to count its lessons done. Why it is built this way is in [docs/design/EXAM-AND-LEVEL-TESTS.md](docs/design/EXAM-AND-LEVEL-TESTS.md).
- **History and more exam tasks for A2 + history.** 120 history questions on the official syllabus's facts, in our own words (matching, multiple choice and the four eras), and 114 listening and reading questions in the exam's format (voice messages, dialogues, places, public notices, gap texts), each with a line on why the answer is right. Every part of the A2 + history exam can now show a number on the Exam screen.
- **The official exam papers as timed mocks.** Say "set up the official papers" to your agent: after your yes to the size (about 75 MB a session) and the source, it downloads the Ministry's past A2 + history papers onto your computer and turns each one into a full mock with the real sections, times and official answers, checked against the official key. Listening plays the official recording; speaking shows the oral paper's photos. The Exam screen lists them by itself, and their questions never appear in practice, so a mock is a first sight and counts as evidence; after it, what you got wrong can come back as a review. The papers stay on your computer: Oknos never ships them ([docs/OFFICIAL-PAPERS.md](docs/OFFICIAL-PAPERS.md) says what their publishers allow). B1's sample papers may not be adapted without the Centre for the Greek Language's permission, so for B1 the card only says where they are.
- **A content pack can carry its own mocks** (`<pack>/mocks/*.json`), listed on the Exam screen without the coach writing them; `"mock_only": true` in its `pack.json` keeps its items for those mocks. `oknos validate` checks the mocks and counts each task's questions against the blueprint.

- **Oknos in Docker**, for a home server, a NAS or a Raspberry Pi: `compose.yaml` and one command start the web app, and you study from your other devices ([docs/DOCKER.md](docs/DOCKER.md)). Each release publishes the image as `ghcr.io/soulipaco/oknos` for PCs and ARM boards. The image is about 600 MB (ffmpeg, for making new podcast episodes, is an option when you build it yourself). By default it opens on the server only, as the app has no passwords; the guide says how to reach it from your home network or, through Tailscale, from your phone. The idea and the first version came from [drboyoz](https://github.com/drboyoz)'s fork.
- **GitHub Copilot as a fourth agent**, for the chat and the Coach screen's runs (Settings → Agents). Its command-line program (`copilot`) reads the skills and `AGENTS.md` as they are. In the chat it only reads; a run may write only in your learner folder and may run no command, so the app does the `oknos` steps for it, as for Codex. Copilot is paid by AI credits: each run is capped at 300 credits and its result card says what it spent (a short marking run took about 1 credit). VS Code's own `copilot` stand-in is not taken for the program.
- **184 more word pictures**, mostly from the Oknos book: its verbs (recycle, celebrate, rescue, vote, take a nap…), adjectives (ill, bored, waterproof, ancient, pregnant, frozen…) and A2 nouns (idea, dream, nature, payment, rush hour…). 1,251 pictures in all; 108 of the open book's 218 words and 1,299 of the Oknos book's words now have one.
- **Your keys, from the app.** Settings has a Keys tab: paste a key for Google, Azure, OpenAI, Gemini or ElevenLabs, press Save, and Test asks that service whether the key works (a free call; a refusal is shown in the service's own words). Remove takes it away again. Nobody has to find and edit `learner/secrets.env` any more, though it still works by hand. A saved key is used at once, never shown again (only its last four characters), and sent only to its own service.

### Changed

- **The coach's mocks follow the real papers.** The `mock-exam` skill now writes a mock to the anatomy of the official papers (sections, task types, question counts, timing, difficulty, marking), taking the installed papers as its model and never their questions.

### Fixed

- **Tomorrow's prep runs on a laptop on battery.** Windows refused the scheduled prep while the laptop was unplugged (and stopped one when it was unplugged mid-run), and a start missed while the computer slept was lost. New schedules start on battery, keep going and run as soon as they can after a missed start; `oknos schedule list` names an older task that would not, and `oknos schedule repair` fixes it.
- **The prep and the personal podcast keep up with a fast learner.** The coach's report now has `pace`: the chapters finished in the last three days and how many coach items each lesson has. When two or more chapters were finished in that time, the daily prep writes for the next lessons too, and for any lesson just read that has few exercises; the daily episode brings in words of the newest chapter read.
- **A podcast started on its episode's page no longer stops when you leave the page.** It carries on in the bar at the bottom of the window from the same place, where it can be paused or closed, and opening the page again (or the browser's back button) carries on there. Before, only an episode started from its card played in the bar.

### Security

- **The app now answers only by its own names.** A web page could get round "listens on this computer only" with DNS rebinding: its site's name is made to point at 127.0.0.1, and the browser then lets that page read your record, start the chat's agent or write a key, as if it were the app. Oknos now refuses any request whose address is not an IP address, `localhost` or a Tailscale name (`*.ts.net`), before it reaches the app. A home server opened by a name of its own (such as `nas.local`) lists it in `OKNOS_ALLOWED_HOSTS` ([docs/DOCKER.md](docs/DOCKER.md)). Found while adding Settings → Keys.

## [0.5.0] - 2026-12-03

The first versioned release. It gathers what arrived after the repository went public on 2026-11-26: the app gains a shell, a chat with the learner's own agent, a screen for the coach's work, a record of progress and a design system of its own.

### Added

- **The chat beside the app.** A small "Sohbet" button on every screen opens a panel where the learner talks to their own agent on this computer: Claude Code, Codex or Antigravity. Each message carries what is on screen (the card and the answer given, the chapter section in view, the line tapped, selected text), so "why is this wrong?" needs no copying. The agent only reads; what it can do in the app it offers as buttons, and only the learner's tap acts. Conversations stay in `learner/chats/`, and a Claude Code or Antigravity one can be continued in a terminal.
- **The voice chat (experimental).** A spoken conversation with a Greek tutor through Codex's realtime voice, on the learner's own Codex sign-in. Off until the learner says yes, because their voice goes to OpenAI. The tutor speaks slow A1 Greek with help in Turkish or English; the transcript is saved, no audio is kept, and the app counts the minutes and Codex's usage meter, since Codex gives no figure of its own. Codex marks this interface experimental, and a full conversation through a real microphone has not been tried yet.
- **The Coach screen** (`?coach`, "Koç"). Everything the agent can do for the learner, as a list: a check-in, marking writing and speaking, preparing tomorrow, bringing something from life, a plan, a mock exam, exam dates, a chapter's podcast script. Each starts with a tap after a sheet that says its time and cost; a working card shows the agent's current step, with Stop, and the result card its summary. Runs are fenced: with Claude Code a run may write only in the learner folder and `content/private/`; Codex runs in its own sandbox in the learner folder, and the app does the `oknos` steps around it.
- **An agent per feature.** Settings → Agents chooses the chat's agent and model, the agent of the Coach screen's runs, and the voice chat. Antigravity can answer in the chat (read-only) and, labelled experimental, run the coach's work, fenced by deny rules and a check of `git status` after the run; the sheet shows its weekly Gemini quota before and after.
- **Files from the app, read locally.** Photos, PDF, Word, Excel, PowerPoint, text and CSV can be dropped on the coach's capture card. `oknos extract` reads their text on this computer (PDF text, Office tables, CSV, and Tesseract OCR when it is installed), so an agent spends tokens only on what it cannot read.
- **The Progress screen** (`?progress`). The learner's record as a dashboard: the streak and the longest, this week's minutes against the plan, words learned, answers and accuracy, a six-month calendar of study days, week-by-week charts, every lesson's ring, reviews due in the next 14 days, accuracy by area, readiness per exam unit over the last eight weeks, and the words missed most with "practise your mistakes". Charts are inline SVG, with no library.
- **The app shell.** A sidebar on a wide screen (Study, Your record, Settings), which shrinks to its icons by choice or below 1024 px, and a tab bar with a "More" sheet on a phone. A study session and a mock exam have no shell.
- **Settings** (`?settings`). What a learner may change without the agent, each with a line of explanation, saved at once: study (language, theme, minutes, days, course, exam, level, name, goal, interests), voice, podcast, agents, and a read-only "This computer" (which keys are present, scheduled runs, Tailscale, the agents and ffmpeg found, and the version).
- **The report form.** The ⚑ button on a card, a learn card or a chapter section opens a small form: preset reasons (wrong answer, confusing, bad audio, something else) and a box for the learner's own words, saved only on Send.
- **Pictures for numbers and colours.** 30 pictures show a quantity without a digit (dot tiles for 0–9, counting rods and hundred-blocks for 10–900), 10 brushstroke pictures cover the 12 colour words, and "pick the picture" offers a number among numbers and a colour among colours. 72 more A1 words got pictures (animals, food, clothes, the house, the body, family, jobs). 1,067 pictures in all.
- **Greek answer options can be heard.** Each Greek option has its own speaker beside it, never inside it, so a tap on the speaker never answers; Shift+1–4 plays an option. 852 new shipped clips voice the options.
- **Podcast cards play in place.** Every episode card has Play, which plays it in a bar fixed to the bottom of the window while other pages open, and "Show the text", which unfolds the script with times to play from.
- **The ElevenLabs queue.** With `podcast.elevenlabs_queue` on, renders leave ElevenLabs out and its chapter episodes wait in a queue that `oknos podcast queue run` makes in order while the month's credits last.
- **Item status `retired`.** A word a learner does not need as a card is never served, but still explained when tapped. 264 of the book's words are retired and 235 moved to a later level, each with the reason in its source.
- **Versioning.** This changelog; the version in `pyproject.toml`, at `/health` and in Settings → This computer; the release steps in `docs/DEVELOPING.md`.

### Changed

- **The design system "Defter"** (the notebook). Tokens at the top of `web/style.css` for type, space, radius, elevation and colour, light and dark: paper and ink, one Aegean accent for the one thing to do, olive and terracotta only for right and wrong. Headings in Noto Serif, which now ships with the app (`web/fonts/noto-serif.woff2`, 56 KB, Latin and Greek, SIL Open Font Licence); the interface in the system sans; icons in one 1.5 px line. One set of components: sheet, raised panel, buttons that are never pills, one badge, chip, segmented control, switch, field and table.
- **The home is a "today" dashboard.** The Aegean today tile (the greeting, the new words waiting with their pictures, the one next action) beside the current lesson; a row of three numbers (streak, words learned, this week's minutes); the coach's note beside a short "would you pass today?" and the coming dates.
- **Koç as a list.** The Coach screen in the Defter look: the suggestion as its one panel, a group per kind of work, a row per action with its time and cost in words.
- **The exam screen** keeps readiness and coverage; its 28-day grid and the areas moved to Progress, which it links to.
- **Greek clips of two or more sentences** are read one sentence at a time with a short pause, as the maintainer chose by ear; the shipped clips of more than one sentence were made again.
- **Coach runs default to Claude Code**, then Codex. Codex runs no longer use `--full-auto`, which Codex removed.
- **Wording.** The Turkish screens all say "sen"; crude, garbled or wrong Turkish and English were fixed across both books, the items and the podcast scripts, in two passes.
- **An `ask` can carry `el`**, the question in simple Greek, with the learner's language behind "Translate".

### Fixed

- The maintainer's flags of 2026-11-30 and 2026-12-02: alphabet listening, verb forms, a doubtful word; each gap of a verb card coloured by its own result; the answer shown is the form the card offered; options in Latin letters get no Greek speaker.
- A verb card with two or more gaps to choose no longer ends in an error, and a table or a sentence with several gaps gets one Greek keyboard, not a stack.
- The learn card of a new word can be flagged too.
- A podcast no longer shows a false "script changed" banner on Linux.
- The speech model already on this computer is used without asking again.
- The chat keeps the text selected on the page when its box is clicked.
- Dark text on small primary buttons, a chapter's sideways scroll at 375 px, and the chat button covering the end of a page.

## Milestones before versioning

### 2026-11-29 to 30: the public demo

- A live demo on Render's free plan, at https://oknos-demo.onrender.com: the whole app with a simulated demo learner and the open content only, one shared learner, nothing a visitor types kept, a fresh learner every day (`OKNOS_DEMO`, `deploy/demo/`, `render.yaml`).

### 2026-11-26: the open book and the public repository

- The maintainer's 26-chapter book became open content (`content/open/oknos-book/`, CC BY-SA 4.0) and the default course, with 2,780 words whose meanings were written new; passages close to the commercial textbook it once followed were rewritten. A learner's history moves to the open items by itself (`src/oknos/moves.py`).
- The book's 26 podcast episodes ship with the repository (`content/open-podcasts/`), voiced by Google only, and the shipped voice clips cover the open book.
- The repository went public on 2026-11-26, after a check that nothing private was ever committed and a history rewrite of e-mail addresses and paths. Contributions are welcome: `CONTRIBUTING.md`, issue forms, a code of conduct, `SECURITY.md`.
- The README got its developer side ("Built and run by agents"), brand badges, and a way to set Oknos up without an agent (`docs/MANUAL.md`).

### 2026-11-22 to 25: the voice, the films and the podcasts

- The Greek voice (phase 10): every Greek text is made ahead of time as a clip by the learner's chosen service, with the learner's own keys; the open content ships with Google Chirp 3 HD clips, so a fresh clone sounds right with no key.
- Three short painted films of the Oknos myth, with Greek captions, a Greek voice and a background made from numbers; the films page and a one-time welcome.
- Podcast lessons (phase 11): an episode is a script first, checked, cast with a voice per person and joined into one mp3 for the Podcast page; personal daily and weekly episodes from the learner's record.
- Tailscale Serve chosen for the learner's own phone, on a private network only (`docs/HOSTING.md`).

### 2026-11-21 to 24: Oknos, its look and its pictures

- Greek Coach was renamed Oknos, after the figure of sloth in a painting at Delphi, with a rope ring, an icon and a donkey.
- The app wears the brand: every progress bar a plaited rope, a lesson's ring that closes as it is learned, line icons.
- Pictures for words (phase 9), drawn through Codex and reviewed one by one, and "pick the picture"; scenes of the story above the open book's dialogues.
- A guard that keeps private things private, and CI on Ubuntu and Windows (phase 7).
- The README's first GitHub face, with screenshots made from a demo learner (`scripts/readme_images.py`).

### 2026-11-19 to 20: the book and tap-a-word

- The book (phase 5c): a chapter to read before each stage's practice, with dialogues spoken aloud and inline checks; a stage's new words wait until its chapter is read. All 26 chapters of the book curriculum were written: Sonnet drafted, Opus reviewed.
- Every tappable Greek word has a meaning, and no question hides behind "Translate" (phase 5d).
- The open course's book: 12 chapters with a story running through it (`content/open/open-book/`).
- Every screen got its own URL, so the browser's back and forward work.

### 2026-11-15 to 17: the study loop

- The design, the specification and the phased build prompts.
- The walking skeleton and the study loop (phases 2 and 3): FastAPI, SQLite, spaced repetition and a daily session sized to the learner's time.
- The coach (phase 4): the agent reads `oknos report` and writes files the app takes in, never the database.
- Exam mode (phase 5): the exam blueprints, readiness per unit against each exam's real pass rule, coverage, and timed mock exams.
- Progression (phase 5b): a curriculum the learner moves through, and screens to see and choose what to practise.

[Unreleased]: https://github.com/soulipaco/oknos/compare/v0.9.0...HEAD
[0.9.0]: https://github.com/soulipaco/oknos/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/soulipaco/oknos/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/soulipaco/oknos/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/soulipaco/oknos/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/soulipaco/oknos/releases/tag/v0.5.0
