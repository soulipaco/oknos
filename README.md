<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.webp">
    <img src="docs/img/hero-light.webp" alt="The Oknos home screen with its sidebar: a deep blue Today panel greets you with Καλημέρα and shows the new words waiting, each with its picture, and the button to start today's 20 minutes; beside it the current lesson, and below it the days in a row, words learned and minutes this week. Over it float a practice card asking which of four pictures shows a Greek word, and a painted scene at a bakery with Greek sentences to mark true or false." width="100%">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/oknos-lockup-dark.svg">
    <img src="docs/brand/oknos-lockup-light.svg" alt="Oknos" width="240">
  </picture>
</p>

<h3 align="center">Learn Greek the lazy way. Your agent does the rest.</h3>
<p align="center"><em>You plait the rope. The donkey carries the load.</em></p>

<p align="center"><a href="#only-in-oknos"><b>I want to learn Greek</b></a> &nbsp;·&nbsp; <a href="#built-and-run-by-agents"><b>I build with agents</b></a> &nbsp;·&nbsp; <a href="docs/FOR-RECRUITERS.md"><b>I'm hiring: Oknos in two minutes</b></a></p>

<p align="center">
  <a href="https://github.com/soulipaco/oknos/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/soulipaco/oknos/ci.yml?branch=main&style=flat-square&label=CI&labelColor=1e2a32" alt="CI status on Ubuntu and Windows"></a>
  <a href="https://github.com/soulipaco/oknos/releases"><img src="https://img.shields.io/github/v/release/soulipaco/oknos?style=flat-square&label=release&color=1f5f8b&labelColor=1e2a32" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-1f5f8b?style=flat-square&labelColor=1e2a32" alt="Code: MIT licence"></a>
  <a href="content/open/LICENSE.md"><img src="https://img.shields.io/badge/content-CC_BY--SA_4.0-1f5f8b?style=flat-square&logo=creativecommons&logoColor=white&labelColor=1e2a32" alt="Content: CC BY-SA 4.0"></a>
  <a href="content/open/oknos-book/"><img src="https://img.shields.io/badge/open_book-26_lessons,_2,780_words-1f5f8b?style=flat-square&labelColor=1e2a32" alt="The open book: 26 lessons and 2,780 words"></a>
  <img src="https://img.shields.io/badge/runs-on_your_computer_only-1f5f8b?style=flat-square&labelColor=1e2a32" alt="Runs on your computer only">
</p>

**Oknos** is a Greek learning app for people who live in Greece and need a certificate: the **A2 + history** exam for long-term residence, or **Ελληνομάθεια B1**. It is made for people who tried before and stopped. It runs **only on your own computer**, and the coding agent you already use (Claude Code, Codex, GitHub Copilot, OpenCode or Antigravity) installs it, runs it and **coaches you from inside the app**.

<p align="center"><a href="https://oknos-demo.onrender.com"><b>▶ Try the live demo</b></a> (nothing to install; it may take a minute to wake up) &nbsp;·&nbsp; <a href="CHANGELOG.md">What's new in 0.9.0</a></p>

> **Türkçe:** Uygulama Türkçe ve İngilizce. Bu sayfayı Türkçe okumak için ajanına "README'yi Türkçeye çevir" demen yeterli.

## Only in Oknos

Flashcard apps give you cards. Oknos also gives you a coach: your agent reads how you have been doing, on your own computer, and its work shows up in the app.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/loop-dark.webp">
    <img src="docs/img/loop-light.webp" alt="Three steps, one after another. 1, you write the e-mail in the app: a card asks for an e-mail to the building manager about a broken lift, and a Greek e-mail is typed in. 2, your agent marks it against the exam: about 7.5 of 10 on the A2 exam scale, with points for the task, the language, the register and length. 3, your mistakes come back as practice: a card asks for the verb after να, and the right answer, καλέσετε, is chosen with a one-line why." width="640">
  </picture>
</p>

- **Your e-mail, marked like the exam.** Write the exam's e-mail in the app. Your agent corrects it, explains the two or three mistakes that matter, estimates the score on the exam's scale, and writes short exercises from your mistakes. They are waiting in your next session.
- **A letter from the tax office becomes a lesson.** Drop a photo of a letter, a bill or a class handout on the Coach screen, or say "today in class we did…". Its words, a reading task and its verbs come in your next sessions, with names and numbers replaced.
- **Tomorrow, prepared tonight.** If you say yes, your agent prepares tomorrow's practice every evening by itself and marks what you handed in. With a voice key of your own, it can add a short daily podcast of your own weak words.
- **A chat that sees your screen.** Ask "why is this wrong?" and the chat already knows the card and the answer you gave. It only reads: what it suggests is a button, and nothing changes until you tap it.
- **An honest plan to a real date.** Your agent checks the official pages for the next exam dates, plans week by week from your real pace, and says plainly when a date is too close and what to drop.

The app works without an agent too: the book, the practice, the exam screens and everything below. These five are what an agent adds ([what needs one](#without-an-agent)).

## Exam preparation

Oknos tracks both exams side by side, part by part, against each one's **real pass rule**, from facts checked against the official sources: **A2 + history and culture** (at least 50 of 100 points, and half the points in four of its five parts) and **Ελληνομάθεια B1** (at least 15 of 25 in each of its four skills).

<table>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-exam-dark.webp"><img src="docs/img/app-exam-light.webp" alt="The Exam screen, titled Your way to the exam, for A2 + history: a next-step card says the learner is at A1 while the exam is at A2, so the book is the exam preparation for now, with Start and Try the A1 test early; below it the road of level tests, A1 marked you are here, with reading and listening taken early, and A2 and B1 later, three forms each."></picture></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-ready-dark.webp"><img src="docs/img/app-ready-light.webp" alt="Would you pass today? A table of the five parts of the A2 + history exam: history, listening and reading above the line, each with points and a range on a small bar; writing and speaking not enough evidence yet, with what would change each row; under it the verdict: can't tell yet."></picture></td>
  </tr>
  <tr>
    <td align="center"><b>One next step, and the road.</b> <sub>What to do now and why, then a level test at the end of A1, A2 and B1.</sub></td>
    <td align="center"><b>Would you pass today?</b> <sub>Part by part, with a range, and what would change each row.</sub></td>
  </tr>
  <tr>
    <td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-answers-dark.webp"><img src="docs/img/app-answers-light.webp" alt="An A1 level test, form 1, after two parts: reading 20 of 20 and listening 16 of 20, pass line 12. The listening answers are open: each question with a dot for right or wrong, the right answer in bold, and a line on why."></picture></td>
    <td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-marked-dark.webp"><img src="docs/img/app-marked-light.webp" alt="A marked e-mail: the coach's summary, about 7.5 of 10 on the A2 exam scale with points per criterion, the e-mail as written beside the corrected one with every change highlighted, the three mistakes that matter with why, and a button to practise the three exercises made from them."></picture></td>
  </tr>
  <tr>
    <td align="center"><b>See the answers.</b> <sub>After each part of a test or mock: the right answer to every question, and why.</sub></td>
    <td align="center"><b>Writing marked on the exam's scale.</b> <sub>By your agent, labelled as an estimate.</sub></td>
  </tr>
</table>

- **One next step.** The Exam screen opens with what to do now, why, and which part of the exam it moves. Before your lessons reach the exam's level it says so plainly and sends you to the next chapter, instead of showing empty bars.
- **Level tests at the end of A1, A2 and B1.** In the real exam's format at about half its length, one timed part at a time; one part a day is fine. Three forms per level come with the app, and your agent writes another when you have taken them all. Take one early as a map of what to learn: failing never stops you reading on, and passing early can count that level's lessons done, if you want.
- **See the answers** after every part: each question with the right answer and why.
- **"Would you pass today?"** for each part of each exam, with a range. Only your first try at each exam-format question counts, at the exam's level, and with too little evidence it says "not enough evidence" instead of a number.
- **Practice for every part of A2 + history:** 120 history questions on the official syllabus's facts, in our own words, and 114 listening and reading questions in the exam's formats (voice messages, dialogues, places, public notices, gap texts).
- **Timed mocks**, section by section, on the real times; the clock keeps running if you leave, as in the exam. Your agent writes them to the anatomy of the official papers, never with their questions.
- **The official past papers, on your computer.** Say "set up the official papers" to your agent. After your yes to the size (about 75 MB a session) and the source, it downloads the Ministry's past A2 + history papers, converts each one, checks every auto-marked answer against the official key (and answers each question again itself; what it cannot reconcile is left out), and makes each paper a timed mock with the official recording and the oral paper's photos. Their questions never appear in practice, so each mock is a first sight, and the next step keeps two of them unseen for your last six weeks. This repository holds no paper. The B1 sample papers are only pointed to, because their publisher does not allow adapting them. Details: [docs/OFFICIAL-PAPERS.md](docs/OFFICIAL-PAPERS.md).

A level test is advice, not a certificate, and the scores for writing and speaking are estimates: see [Honest by design](#honest-by-design).

## Quick start

**Just want to look first?** Open the [live demo](https://oknos-demo.onrender.com). It is the whole app with a demo learner who has practised for 24 days: the book, the practice, the exam screens, the progress, the podcasts and the films. Everyone shares that learner, nothing you type is kept, and it starts afresh every day. The free server sleeps when nobody visits, so the first visit can take a minute. What the demo leaves out is the coach and the chat.

**With an agent** (the easiest way): install an agent such as the Claude desktop app (Claude Code) or Codex and sign in, or, with no account at all, OpenCode. Then say:

> **"Download `https://github.com/soulipaco/oknos` and set it up for me."**

The agent installs what is needed, starts the app and puts an **Oknos** shortcut on your desktop. After that, double-click **Oknos** whenever you want to study; you don't need the agent open for that. (Already have the code? Open the folder in your agent and say "set this up for me". The agent's steps are in [`.agents/skills/setup/SKILL.md`](.agents/skills/setup/SKILL.md).)

### What an agent costs

Oknos is free, and studying with it needs no agent. The coach runs on the agent you install, on that agent's own plan:

| Agent | On its free plan | The cheapest plan for a daily prep every evening |
|---|---|---|
| **OpenCode** | Free models, no account: the chat, and a short run now and then | Not advised on the free models |
| **GitHub Copilot** | Free plan with an unpublished monthly allowance: the chat and some runs | Copilot Pro, $10 a month |
| **Antigravity** (experimental) | A small weekly quota: the chat and an occasional run | Google AI Pro, $19.99 a month |
| **Claude Code** | Not on the free plan | Claude Pro, $20 a month |
| **Codex** | Unclear on ChatGPT's free plan | ChatGPT Plus, $20 a month |

Prices are from the vendors' own pages on 2026-12-06; what fits a plan is our estimate, worked out in [docs/AGENT-PLANS.md](docs/AGENT-PLANS.md). On a free plan, leave the daily prep off or run it a few times a week: everything else in the app works without it. The app counts what every run and chat turn used (Settings → This computer → "What your agents cost"), and your voice-service keys go in Settings → Keys, tested with one tap. One daily prep on Claude Code with Sonnet 5.5 took 1.7 minutes and about $0.70 of usage at API prices (measured once, on a copy of a learner's record).

### Without an agent

You don't need an AI to use Oknos. Nothing in the daily study calls one, and you can set it up yourself in about five minutes:

1. **Get the code.** On this page, click the green **Code** button → **Download ZIP** (about 340 MB: the recorded voice and podcasts are inside), and unzip it into a normal folder, for example your Documents (not a OneDrive or iCloud folder). Or take a fixed version from [Releases](https://github.com/soulipaco/oknos/releases). With git you can run `git clone https://github.com/soulipaco/oknos` instead.
2. **Install uv**, a free tool that brings Python and everything else the app needs. You only do this once, and it needs no admin rights. Run the line for your system in a terminal (on Windows, PowerShell from the Start menu; on a Mac, Terminal):
   - Windows: `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`
   - macOS or Linux: `curl -LsSf https://astral.sh/uv/install.sh | sh`

   Then close the terminal and open a new one.
3. **Start Oknos.** Go to the folder and start it (on Windows, you can also right-click the folder and choose *Open in Terminal*):
   ```
   cd path/to/oknos
   uv run oknos start
   ```
   The first start downloads what the app needs and takes a minute or two. Then the app opens in your browser at `http://127.0.0.1:8642`. You can choose English or Türkçe in Settings.
4. **Optional: a desktop icon.** Run `uv run oknos shortcut` and from then on double-click **Oknos** on your desktop. `uv run oknos stop` stops the app. `uv run oknos health` checks the install and says which version you have.

**What you get on your own:** the whole app. That means the 26-lesson book and the Oknos B1 and B2 courses with their recorded Greek voice, the daily practice and its reviews, the pictures, tap-a-word meanings, the 55 podcast episodes, the films, practice in the exam formats, the "would you pass today?" screen, your Progress and the Settings.

**What needs an agent:** the coaching and the chat. Without one, nothing makes new exercises around your mistakes, marks the writing and speaking you hand in (they are kept until something does), makes a plan or a mock exam, turns your class or a letter into practice, or checks the exam dates. You can add an agent at any time; it reads where you are and carries on from there.

**On a home server?** A NAS, a Raspberry Pi or any computer that is always on can run the app in Docker, with one file and one command, and you study from your other devices: [docs/DOCKER.md](docs/DOCKER.md).

Comfortable in a terminal? [docs/MANUAL.md](docs/MANUAL.md) shows how to do most of the coaching by hand as well: the settings, your own exercises, other voices, podcasts, marking, and your record as data.

## A look inside

<table>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-reader-dark.webp"><img src="docs/img/app-reader-light.webp" alt="A chapter of the Oknos book, lesson 1: a short dialogue in Greek between two people, each line with a play button, under a heading in the serif type of the app."></picture></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-picture-dark.webp"><img src="docs/img/app-picture-light.webp" alt="A practice card that asks which picture shows a Greek word, with four drawn pictures to choose from."></picture></td>
  </tr>
  <tr>
    <td align="center"><b>Read first.</b> <sub>Each lesson starts with a short chapter: a story, its dialogue spoken aloud, grammar explained in Turkish or English. Tap any Greek word for its meaning.</sub></td>
    <td align="center"><b>Then practise.</b> <sub>A session sized to your time, with a natural voice and pictures for the words. Reviews come back just before you would forget.</sub></td>
  </tr>
  <tr>
    <td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-coach-dark.webp"><img src="docs/img/app-coach-light.webp" alt="The Coach screen, titled What your coach can do for you: your coach, Claude Code on this computer, does the work; nothing starts until you tap. A suggestion, Make my plan, with its time and a button, then the list: check in with your coach, mark my writing and speaking, and more, each with its time."></picture></td>
    <td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-progress-dark.webp"><img src="docs/img/app-progress-light.webp" alt="The Progress screen of a demo learner: a card to open Quest mode, then this week's minutes against the plan, answers and share right, a bar for each day of the week with the chosen day's numbers under it, and the words missed most."></picture></td>
  </tr>
  <tr>
    <td align="center"><b>Your coach, one tap away.</b> <sub>Everything your agent can do for you, each with its time and cost. Nothing starts until you tap.</sub></td>
    <td align="center"><b>Your record, all of it.</b> <sub>Days, minutes, words, every lesson's ring and readiness week by week, drawn from what you did on this computer.</sub></td>
  </tr>
</table>

<details>
<summary><b>More screens</b>: the book, a scene from the story, the films</summary>
<br>

<table>
  <tr>
    <td width="33%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-book-dark.webp"><img src="docs/img/app-book-light.webp" alt="The Book screen: the current lesson of the Oknos book with its progress ring, its goal, its words with pictures, its buttons to practise or read again and its podcast episode, still unplayed, above the tree of all the courses."></picture></td>
    <td width="33%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-scene-dark.webp"><img src="docs/img/app-scene-light.webp" alt="An exam-format task: a painted scene at a bakery, and Greek sentences to mark true or false."></picture></td>
    <td width="33%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/app-films-dark.webp"><img src="docs/img/app-films-light.webp" alt="The films page: two short painted films of the Oknos myth, Oknos and the donkey, and The dream."></picture></td>
  </tr>
  <tr>
    <td align="center"><b>A book of 26 lessons.</b> <sub>From the alphabet to B1.</sub></td>
    <td align="center"><b>Exam formats from day one.</b> <sub>True or false, gap fills, matching, listening, writing and speaking.</sub></td>
    <td align="center"><b>Films about the name.</b> <sub>With Greek captions to read along.</sub></td>
  </tr>
</table>
</details>

Screens from a demo learner with the open content only, made by [`scripts/readme_images.py`](scripts/readme_images.py); the marked e-mail and its exercises were written there the way the `mark` skill writes them. Light or dark follows your system.

## What you learn

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/what-you-learn-dark.svg">
  <img src="docs/img/what-you-learn-light.svg" alt="The Oknos book: 26 stages, from reading Greek through A1 and A2 to B1, aimed at the A2 + history and Ελληνομάθεια B1 exams. You can import your own coursebook privately.">
</picture>

- **The Oknos book**, an open course in 26 stages: reading Greek, 24 lessons and a bridge to B1. Each starts with a chapter to read, and its practice opens after it. A new word is shown and explained before it is ever tested. A shorter course of 12 chapters, with a story running through it, is there too and adds its words and scenes to the book's lessons.
- **Then Oknos B1 and Oknos B2**, two more courses of 13 chapters each, for when the book is done, each closed by its own level test; and extra A1–A2 practice with three short history chapters inside the book. All the courses sit in one tree on the Book screen: look into any of them, and switch when you like.
- **Pictures and a voice.** More than a thousand pictures for words, drawn for Oknos, and painted scenes of the story. Every Greek text of every course comes with a natural recorded voice, so it sounds right from the first day with no setup. With your own key for a voice service (Azure, Google, Gemini, ElevenLabs or OpenAI) the agent can voice everything else too, in the voices you like best.
- **Podcast lessons** to listen to on the go: one for each chapter of the courses (55) ships with the app, in Greek with explanations in Turkish, and the Podcast screen shows which ones you have listened to. Your agent can make more, including a short daily review of your own words, filed under the lessons it rehearses.
- **The exam, from the first lesson**: its task formats in the practice, level tests, mocks and an honest "would you pass today?" ([Exam preparation](#exam-preparation)).
- **Your own material**, if you have it. Import a coursebook you own, a word list or handouts, and they become your course. They stay private, on your computer.
- **On your phone too**, if you want: through your own private network (Tailscale), never the open internet. See [docs/HOSTING.md](docs/HOSTING.md).

## Say it to your agent

Tap it on the Coach screen, or open your agent in the Oknos folder and say:

| You say | What happens |
|---|---|
| **"coach"** or "how am I doing?" | How it is going, your two or three weakest areas, feedback on your writing, and next week's exercises already in the app. |
| **"today in class we did…"** | Practice built from your lesson, or from a letter or photo you drop on the Coach screen. |
| **"mark my writing"** | Corrections and an exam score, shown in the app next to what you wrote. |
| **"make me a plan"** | A week-by-week plan to a real exam date, which says plainly whether it is realistic. |
| **"give me a mock exam"** or "set up the official papers" | A timed mock in the exam's format, then marked; or the real past papers as mocks, on your computer. |
| **"tutor"** or "role-play the landlord" | A short conversation in Greek at your level, also from your phone. |

The Coach screen lists the rest: podcasts, exam dates, importing your own book.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/how-it-works-dark.svg">
  <img src="docs/img/how-it-works-light.svg" alt="You study in the app in your browser, with no agent needed. The app saves your progress in a folder on your computer. Your agent reads a report of it and writes exercises, feedback and a plan, which the app picks up. Everything stays on your computer.">
</picture>

- The app runs at `http://127.0.0.1:8642`, only on your computer. Your progress, mistakes and writing stay in a local folder. There are no accounts and nothing is uploaded.
- You study in the app every day. The agent is not needed for that.
- When you want your coach, open the Coach screen or the chat in the app, or your agent itself. It reads a report of how you have been doing and writes exercises, feedback and a plan as files, which the app takes in. It never touches your record directly.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/a-day-dark.svg">
  <img src="docs/img/a-day-light.svg" alt="A day with Oknos: 1. Read the chapter. 2. Today's session. 3. Tap any word. 4. Once a week, write or speak. 5. The donkey (your agent) marks your writing and prepares tomorrow.">
</picture>

## New in 0.9.0

The quest release:

- **Quest mode:** the book as a sea map, each level an island, each lesson a quest of eight activities (the chapter, its dialogues, practice, the lesson podcast and more), so you see what is left for 100%. Open it from the menu under Progress, or from the card at the top of Progress.
- **Lesson rings count what you have learned**, not what you answered right once; the next lesson still opens as before.
- **Podcast keeps one course panel on both tabs**, and Your own reviews lists your recordings with the lessons each one covers.

[All the changes](CHANGELOG.md), and what came in 0.8.0 (the redesign release), 0.7.0 (the courses release), 0.6.0 (the exam release) and 0.5.0, the first release.

## Why "Oknos"?

<img src="docs/brand/donkey-working-light.svg" alt="" width="64" align="right">

In a painting at Delphi described by Pausanias, **Oknos** (Ὄκνος, "sloth" or "hesitation") sits plaiting a rope while a donkey eats it as fast as he plaits it. That is what happens to the Greek you learn and never review. In this app the donkey is on your side: your agent carries the load, so the rope gets longer. More in [docs/brand](docs/brand/README.md).

<p align="center">
  <img src="docs/img/film-preview.webp" alt="A preview of the film Oknos and the donkey: painted shots of Oknos plaiting his rope at Delphi while a donkey eats it, with Greek captions and English lines under them." width="560">
</p>

Two short painted films (about 45 seconds each) tell the story: **Oknos and the donkey**, from Pausanias, and **The dream**, where Oknos dozes under an olive tree. The captions are simple modern Greek with an English or Turkish line under them, so they are reading practice too, and they can play with a Greek voice and a quiet background of wind, cicadas and goat bells. The first film welcomes you the first time you open the app. How they are made: [docs/brand/animations](docs/brand/animations/README.md).

## Built and run by agents

<img src="docs/brand/donkey-ready-light.svg" alt="" width="64" align="right">

Oknos is one person's project, built and run by coding agents. The maintainer decided what to build, looked, listened and said yes or no. Claude Code wrote the code, the tests, the docs and both books; Codex drew the pictures; Google's voices read what ships. It is not a demo of agents for their own sake: its maintainer studies with it every day. The parts below are what a developer can take away. *(Hiring? [Oknos in two minutes](docs/FOR-RECRUITERS.md).)*

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/by-the-numbers-dark.svg">
  <img src="docs/img/by-the-numbers-light.svg" alt="Oknos by the numbers: 38 chapters in two open books, 2,780 words with meanings, 1,251 word pictures, 48 scenes and film frames, 18,389 shipped voice clips, 15 agent skills, 691 tests and 244 commits since 2026-11-15, all counted from the repository by scripts/make_brand.py.">
</picture>

### One harness, any agent

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/harness-dark.svg">
  <img src="docs/img/harness-light.svg" alt="Claude Code, Codex, GitHub Copilot, OpenCode and Antigravity (experimental) read the same AGENTS.md and 15 skills. The agent reads the learner's report with oknos report --for a skill and writes packs, feedback and a plan into the learner folder, which oknos validate checks and the app takes in. A coach run starts from a tap or a schedule, after a yes, as claude -p, codex exec, copilot -p, opencode run or agy -p. A run writes only in learner/ and content/private/, has no shell and cannot read the keys file.">
</picture>

- **One instruction file, skills in plain Markdown.** [`AGENTS.md`](AGENTS.md) is read by every harness (`CLAUDE.md` only imports it); the long detail lives in [`docs/STATE.md`](docs/STATE.md), so it is not read again on every turn. **15 skills** in [`.agents/skills/`](.agents/skills/) start from what a learner would say ("coach", "mark my writing", "bu dersin podcast'ini yap"); one copy each, and a test keeps Claude Code's pointers in step.
- **The agent works only through files.** It reads one JSON report (`oknos report --for <skill>`, cut to what that skill reads) and writes item packs, feedback and a plan. `oknos validate` checks them, the Greek included, and the app takes them in. The agent never touches the database, so any harness that can read and write files can coach, and an agent's mistake cannot damage a learner's record.
- **Five agents behind one fence.** Every run writes only in the learner's folders, has no shell, cannot read the keys file, and reaches the web only for the skills that read it; the chat only reads. Each agent holds that fence its own way, and each fence was probed (writes outside, commands, the keys file) before it was trusted ([docs/DEVELOPING.md](docs/DEVELOPING.md)):

  | Agent | How the fence is held | Tried with |
  |---|---|---|
  | **Claude Code** (`claude -p`) | a fixed list of tools, writes allowed in the learner's folders only | the scheduled runs, every day |
  | **Codex** (`codex exec`) | its own sandbox, writable in the learner folder only | the chat and coach runs |
  | **GitHub Copilot** (`copilot -p`) | allow and deny rules, at most 300 AI credits a run | two chat turns, one run |
  | **OpenCode** (`opencode run`) | deny-first rules for that call only, then a `git status` check | two chat turns, one run, on a free model |
  | **Antigravity** (`agy -p`), experimental | deny rules, then a `git status` check; it cannot stop a new file outside the repository | one chat turn, one run |

### The app does the routine, the agent does the judgement

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/run-steps-dark.svg">
  <img src="docs/img/run-steps-light.svg" alt="A coach run in three columns. The app, before: oknos report for the skill, what is due today, transcribe recordings. The agent: write the exercises, mark the writing, write a podcast script. The app, after: oknos validate, one round of fixes, reload, voice and podcast. Below, a daily prep measured: before, Opus 5 doing every step, $11.88, 81 turns and 31 minutes (average of 5 real runs); Opus 5 with the app's steps, $2.59, 16 turns, 9 minutes; Sonnet 5.5, the default now, $0.70, 10 turns, 1.7 minutes (one run each on a frozen copy). API-equivalent dollars. Opus 5, not 5.5: an older command-line Claude Code ran it.">
</picture>

- **Measured first.** Every run and chat turn adds a line to `learner/usage.jsonl`: the agent, the model, turns, tokens, seconds, and dollars with what they mean (API-equivalent, an estimate, AI credits or a quota meter). Settings and `oknos usage` show it. The first count showed where a daily prep's money went: 62% of its turns, and 47% of its cost, were steps the app could do, each one re-reading a context that averaged about 168k tokens.
- **Then cut.** Before a run, the app writes the skill's report, decides what is due today (and starts no agent when nothing is) and transcribes recordings. After it, the app validates, gives the agent one round of fixes in the same conversation, then reloads, builds the voice and renders the podcast. A scheduled exam-dates check fetches the official pages first and starts its agent only when one changed. Each change has a switch back.
- **The model chosen by measurement, not by default.** The same daily prep on Opus 5, Sonnet 5.5 and Haiku 5.5, the three sets reviewed blind by Opus: Sonnet's was the most reliable at about a quarter of Opus 5's cost; Haiku's had wrong answer keys and taught a wrong rule. So runs use Sonnet 5.5, and Haiku only copies exam dates. One run per model is a first measure, and the learner's ⚑ reports on the coming days are the check. Every Opus figure here is **Opus 5, not Opus 5.5**: the command-line Claude Code on the maintainer's machine was too old for 5.5 and fell back to it, now fixed. Opus 5.5 would cost about 57% of Opus 5 on the same tokens (an estimate); how it would rank is not measured. Everything is in [docs/AGENT-PLANS.md](docs/AGENT-PLANS.md), with what each vendor's free plan can do.

### Who made what

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/who-made-what-dark.svg">
  <img src="docs/img/who-made-what-light.svg" alt="Six pipelines. The book: Sonnet drafts, Opus reviews, oknos validate. Word pictures: Claude writes prompts, an image model through Codex draws, Claude reviews each. Scenes and films: storyboards and reference sheets, the image model, review and redraw. Voice: the open Greek text, Google Chirp 3 HD and Gemini, oknos guard. Film ambience: seeded noise and sine waves, film_ambience.py, ffmpeg. Podcasts: the podcast skill writes a script, oknos podcast check, voiced by Chirp 3 HD and Gemini for the shipped episodes.">
</picture>

| | What it did here |
|---|---|
| **Claude Code** (Opus) | The app, the tests, the docs and the skills; the golden chapters and the review of every other one; the review of every picture; the podcast scripts; the "Defter" design, from three directions the maintainer chose between. Nearly every commit. |
| **Claude Code subagents** (Sonnet) | The drafts of the book chapters, 3–5 at a time, the level tests' forms, and the meanings of the book's words. |
| **Codex** (an image model) | The word pictures, the story's scenes and the films' frames, from Claude's prompts, started headless with `codex exec`. |
| **Google** (Chirp 3 HD, Gemini TTS) | The voice clips and podcast episodes the repo ships, and the films' narration. |
| **Plain code** | The film player, the films' wind and cicadas (made from numbers), these diagrams and the screenshots. |

Every draft a model wrote was reviewed by another pass before it shipped: Opus reviewed each chapter against a written checklist (170 Greek fixes and 191 teaching fixes across the Oknos book), solved each level test blind, and looked at every picture. The Oknos book was first written to follow a commercial textbook's syllabus; before it was opened, its text was checked against that textbook and the passages too close to it were rewritten. The voices were chosen by listening tests, and the repo's guard refuses audio from a service whose terms do not allow sharing it.

### Parallel sessions, one checked `main`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/how-it-is-built-dark.svg">
  <img src="docs/img/how-it-is-built-light.svg" alt="One coordinating Claude Code session starts side sessions, each in its own git worktree and branch. Their work passes the checks (oknos guard, pytest, oknos validate), then main moves forward by fast-forward only. A push happens only when the maintainer asks, and CI runs on Ubuntu and Windows.">
</picture>

One Claude Code session coordinates, often steered from the maintainer's phone; side sessions do one task each (a batch of pictures, the book's voice, the design system, this README), each in its own git worktree or on its own files, and leave hand-over notes outside the repo. Their work lands on `main` by fast-forward after three checks: `oknos guard` (nothing from a learner, no private content, no local paths, only publishable audio), `pytest`, and `oknos validate` on the open content. A pre-push hook runs the guard, and CI runs all three on Ubuntu and Windows. A push, a tag or a release waits for the maintainer's yes.

**The full story**, with the review numbers and what no person has checked: [docs/BUILT-WITH-AGENTS.md](docs/BUILT-WITH-AGENTS.md).

## Honest by design

- **No points, no badges, no leaderboard.** The home shows the one next thing to do. Your streak and minutes are there as a record, on the Progress screen, not as a game.
- **Readiness uses only your first try** at each exam-format item, so repeating an exercise does not inflate it. With too little evidence it says "not enough evidence" instead of a number. Writing and speaking scores are the coach's estimates, labelled as such, because neither exam publishes its full marking.
- **The Greek is checked, not perfect.** The books were reviewed by Claude (Opus) against a checklist, not by a Greek teacher. The meanings of the book's 2,780 words and the glossaries were written by Claude (Sonnet) and spot-checked, not checked by a person; 25 doubtful ones are marked for review. Anything that looks wrong can be reported with the ⚑ button in your own words.
- **The level tests are model-written.** Each form was drafted by Claude (Sonnet), then solved blind and reviewed by Claude (Opus); the answer keys held every time, but each review still found questions that could be answered without the skill or had a second defensible answer, and fixed them. No native speaker has read them yet. A level test is advice, not a certificate, and failing one never holds you back.
- **The voice chat is experimental.** It rests on Codex's realtime voice, which Codex marks experimental and does not document. A recorded Greek sentence played into it was heard and answered by voice, but a full conversation through a real microphone has not been tried yet. It is off until you say yes, because your voice goes to OpenAI, and it spends your Codex plan (OpenAI's price is about $0.05 a minute).
- **The agent acts only when you tap.** The chat only reads; what it suggests is a button. A Coach-screen run writes only in your learner folder: Claude Code by its allowed tools, Codex by its own sandbox, GitHub Copilot by its permission rules (it is paid by AI credits, and each run is capped), OpenCode by its rules for that run only (on a free model it may stop at a limit OpenCode does not publish). Antigravity runs are experimental: its own modes did not keep a run in its folder when tested, so Oknos fences it with deny rules and fails a run that changed anything else in the repository, but it cannot stop a new file outside it, and one real run took 7% of a week's Gemini quota.
- **Local only:** no accounts, no tracking, no cloud. A voice service, if you choose one, is sent the Greek text to read and nothing about you.

Status: early, version 0.9.0. Used every day by its maintainer on Windows; the macOS and Linux installs are written but untested.

## The stack

<p align="center">
  <a href="docs/BUILT-WITH-AGENTS.md"><img src="https://img.shields.io/badge/built_with-Claude_Code-D97757?style=for-the-badge&logo=claude&logoColor=white&labelColor=1e2a32" alt="Built with Claude Code"></a>
</p>

Every tool Oknos uses, and what it does here. Nothing marked optional is needed to run it.

| | Its part in Oknos |
|---|---|
| **Made by** | |
| ![Claude Code](https://img.shields.io/badge/Claude_Code-Opus-D97757?style=flat-square&logo=claude&logoColor=white) | Wrote the app, the tests, the docs, the skills and the design system, and made every commit. Reviews every chapter and every picture. For a learner, it is the coach and, by default, the chat. |
| ![Sonnet subagents](https://img.shields.io/badge/Claude_subagents-Sonnet-D97757?style=flat-square&logo=claude&logoColor=white) | Drafted the book's chapters, 3–5 at a time, and wrote the meanings of its 2,780 words. |
| ![Codex](https://img.shields.io/badge/Codex-image_model-1e2a32?style=flat-square) | Drew the word pictures, the story's scenes and the films' frames, from Claude's prompts. Runs the same skills for a learner who uses Codex. |
| **Agents in the app** | |
| ![Codex realtime voice](https://img.shields.io/badge/Codex-realtime_voice-1e2a32?style=flat-square) | Optional, experimental: the voice chat, through `codex app-server` on the learner's own Codex sign-in. |
| ![Antigravity](https://img.shields.io/badge/Antigravity-experimental-4285F4?style=flat-square&logo=googlegemini&logoColor=white) | Optional: the chat's agent (read-only), and, experimental, the agent of the Coach screen's runs, on the learner's own Google sign-in. |
| ![GitHub Copilot](https://img.shields.io/badge/GitHub_Copilot-CLI-1e2a32?style=flat-square&logo=githubcopilot&logoColor=white) | Optional: the chat's agent (read-only) and the agent of the Coach screen's runs, on the learner's own Copilot plan and its AI credits. |
| ![OpenCode](https://img.shields.io/badge/OpenCode-free_models-1e2a32?style=flat-square) | Optional: the chat's agent (read-only) and the agent of the Coach screen's runs, on OpenCode's free models: no account, no key. |
| **Voices** | |
| ![Google Cloud Text-to-Speech](https://img.shields.io/badge/Google_Cloud_TTS-Chirp_3_HD-4285F4?style=flat-square&logo=googlecloud&logoColor=white) | Every Greek clip the repo ships, and most of the shipped podcast episodes. |
| ![Gemini TTS](https://img.shields.io/badge/Gemini-TTS-8E75B2?style=flat-square&logo=googlegemini&logoColor=white) | The films' published narration, and five of the shipped podcast episodes. |
| ![ElevenLabs](https://img.shields.io/badge/ElevenLabs-v4-1e2a32?style=flat-square&logo=elevenlabs&logoColor=white) | The maintainer's own podcasts and clips, on their own computer, chosen by ear. Never in the repo: its audio is not ours to share. |
| ![Azure Speech](https://img.shields.io/badge/Azure-Speech-0078D4?style=flat-square) | An option for a learner with their own key, as are Google, Gemini, ElevenLabs and OpenAI. Nothing it made is shipped. |
| **The app** | |
| ![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white) | The app, its command line (`oknos`) and every script. |
| ![uv](https://img.shields.io/badge/uv-DE5FE9?style=flat-square&logo=uv&logoColor=white) | Installs and runs it: `uv run oknos start`. |
| ![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white) | The small server, on `127.0.0.1` only. |
| ![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white) | The learner's record: one file on their own computer. |
| ![JavaScript, no build](https://img.shields.io/badge/JavaScript-no_build_step-F7DF1E?style=flat-square&logo=javascript&logoColor=black) | The front end: plain JavaScript and CSS on design tokens, no framework, nothing to compile. Charts are inline SVG. |
| ![Noto Serif](https://img.shields.io/badge/Noto_Serif-headings_and_Greek-1e2a32?style=flat-square&logo=googlefonts&logoColor=white) | The serif of the headings, the Greek and the wordmark, shipped with the app (SIL Open Font Licence). |
| ![ffmpeg](https://img.shields.io/badge/ffmpeg-007808?style=flat-square&logo=ffmpeg&logoColor=white) | Joins a podcast episode into one mp3, and mixes the films' sound. |
| ![faster-whisper](https://img.shields.io/badge/faster--whisper-local-555555?style=flat-square) | Optional: transcribes speaking recordings on the learner's computer. |
| ![Tesseract](https://img.shields.io/badge/Tesseract-OCR,_local-555555?style=flat-square) | Optional: reads the text of a photo or a scanned page on the learner's computer, so an agent does not have to. |
| ![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-CI-2088FF?style=flat-square&logo=githubactions&logoColor=white) | Runs the guard, the tests and `oknos validate` on Ubuntu and Windows. |

**Also runs with** any agent that reads [`AGENTS.md`](AGENTS.md) or the skills in [`.agents/skills/`](.agents/skills/):

<p align="center">
  <img src="https://img.shields.io/badge/Claude_Code-D97757?style=flat-square&logo=claude&logoColor=white" alt="Claude Code">
  <img src="https://img.shields.io/badge/Codex-1e2a32?style=flat-square" alt="Codex">
  <img src="https://img.shields.io/badge/GitHub_Copilot-CLI-1e2a32?style=flat-square&logo=githubcopilot&logoColor=white" alt="GitHub Copilot">
  <img src="https://img.shields.io/badge/OpenCode-1e2a32?style=flat-square" alt="OpenCode">
  <img src="https://img.shields.io/badge/Antigravity-experimental-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="Antigravity, experimental">
  <img src="https://img.shields.io/badge/Gemini_CLI-untried-8E75B2?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini CLI, not tried yet">
</p>

Claude Code and Codex are the two it is used with every day, and scheduled runs start either one. GitHub Copilot's CLI reads `AGENTS.md` and the skills as they are; it was tried with two chat turns and one coach run. OpenCode reads them too, and runs on its free models with no account; it was tried with two chat turns and one coach run. Antigravity was tried with a chat turn and one coach run, and stays experimental. Gemini CLI reads `AGENTS.md` once its `context.fileName` setting points there; it has not been tried with Oknos yet.

## Develop it

The commands, how the code is laid out, how a release is made and the documents behind it are in [docs/DEVELOPING.md](docs/DEVELOPING.md). A coding agent starts from [AGENTS.md](AGENTS.md): tell yours what you want to change. What changed in each release is in [CHANGELOG.md](CHANGELOG.md).

## Contributing

Fixes to the Greek are as welcome as fixes to the code, and you can make them with or without an agent. Found a mistake in a lesson? [Open a content issue](https://github.com/soulipaco/oknos/issues/new?template=content.yml): the ⚑ button in the app only reaches your own coach. How to check and send a change is in [CONTRIBUTING.md](CONTRIBUTING.md); questions go to [Discussions](https://github.com/soulipaco/oknos/discussions), security problems to [SECURITY.md](SECURITY.md), and everyone follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Licences and thanks

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-1f5f8b?style=flat-square&labelColor=1e2a32" alt="Code: MIT licence"></a>
  <a href="content/open/LICENSE.md"><img src="https://img.shields.io/badge/content-CC_BY--SA_4.0-1f5f8b?style=flat-square&logo=creativecommons&logoColor=white&labelColor=1e2a32" alt="Content: CC BY-SA 4.0"></a>
  <img src="https://img.shields.io/badge/voice_clips-CC_BY--SA_4.0-1f5f8b?style=flat-square&logo=creativecommons&logoColor=white&labelColor=1e2a32" alt="Shipped voice clips and podcasts: CC BY-SA 4.0">
  <img src="https://img.shields.io/badge/films-CC_BY--SA_4.0-1f5f8b?style=flat-square&logo=creativecommons&logoColor=white&labelColor=1e2a32" alt="Films and their sound: CC BY-SA 4.0">
</p>

- Code: MIT ([`LICENSE`](LICENSE)). Content in `content/open/` (the course, the book, the pictures): CC BY-SA 4.0 ([`content/open/LICENSE.md`](content/open/LICENSE.md)). The films and their sound: CC BY-SA 4.0.
- The open content's voice clips (`content/open-voice/`) and the book's podcast episodes (`content/open-podcasts/`) were made with Google's voices (Cloud Text-to-Speech, Gemini TTS) and are shared under CC BY-SA 4.0.
- Verb forms and the word index use the English Wiktionary's Greek entries (CC BY-SA), as extracted by [kaikki.org](https://kaikki.org).
- Noto Serif, the app's serif and the wordmark's source, is under the SIL Open Font Licence ([`web/fonts/OFL.txt`](web/fonts/OFL.txt)).
- The name comes from Pausanias, *Description of Greece* 10.29.
