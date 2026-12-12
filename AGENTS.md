# Agent Instructions

Oknos (Ὄκνος, the figure of sloth in Greek myth: `docs/brand/README.md`; called Greek Coach until 2026-11-21) is an open-source, local-first Greek learning app that is installed, operated and extended by a coding agent (Claude Code, Codex, or similar). This file is the canonical instruction file for every agent harness; `CLAUDE.md` only imports it.

## Read first

1. `docs/DESIGN.md` — what we are building, for whom, and the decisions already made.
2. `docs/prompts/README.md` — the phased build plan. Check which phase is current before starting work.
3. `docs/SPEC.md` — once it exists (it is produced in phase 1), it overrides `DESIGN.md` where they differ.
4. `docs/STATE.md` — what is built, in detail: read the part you need.

## Quick start

The commands used most, from the repo root (all of them are listed under **Commands** below):

```
uv run oknos start      # start the app in the background and open the browser (http://127.0.0.1:8642)
uv run oknos stop       # stop it
uv run oknos stop; uv run oknos start   # restart: needed after changes to code (src/, web/)
uv run oknos reload     # take in new or edited content (packs, chapters, coach files) without a restart
uv run oknos health     # check the install
uv run pytest                 # run the tests
```

## Current state

**The full state of what is built is in `docs/STATE.md`** (58 KB): read the part you need there, and write what you build or change there, not here. In short:

- **Version 0.7.0** (semver since 2026-12-03; `CHANGELOG.md`, `docs/DEVELOPING.md` "Making a release"). Phases 1–5, 5b, 5c, 5d, 7, 9 (pictures), 10 (the voice) and 11 (podcasts) are built; phase 6 (the friend test) is deferred by the maintainer.
- **Stack:** uv, FastAPI and SQLite (`learner/oknos.db`), a no-build front end in `web/` (the "Defter" design system, `docs/brand/README.md`), UI in English and Turkish.
- **The learner's path:** the Oknos book (`content/open/oknos-book/`, 26 chapters, CC BY-SA 4.0, the default course `curricula/oknos-book.json`) and the shorter open course; read a chapter, then practise (SM-2 reviews, a daily session); tap any Greek word for its meaning; pictures, shipped voice clips, podcasts and films.
- **Exams:** Ελληνομάθεια B1 and A2 + history side by side (`exams/`), readiness per unit, level tests, timed mocks, the official papers module.
- **The agent:** the coach works only through files (`oknos report` in, packs, feedback and coach files out; `docs/COACHING.md`), with the skills below; the Coach screen and scheduled runs start it headless (Claude Code, Codex, Antigravity, Copilot or OpenCode), the chat sits beside every screen, and what it all costs is counted (`oknos usage`, `docs/AGENT-PLANS.md`).
- **Since 2026-12-06 the app does the routine steps of a run** (`src/oknos/runsteps.py`): it gives the agent `oknos report --for <skill>`, decides which parts of a daily prep are due (and starts no agent when none is), checks with one round of fixes, then reloads, builds the voice and renders the podcast. The scheduled exam-dates check starts its agent only when an official page changed (`src/oknos/watchgate.py`). Runs use Sonnet 5.5 (`runs.model`, by full name: Claude Code's aliases still mean older models) at `--effort medium`, Haiku 5.5 and low effort for the exam-dates check; the rollback switches are `runs.app_steps` and `runs.watch_gate` (Settings → Agents).
- **The maintainer's machine:** `daily-prep` scheduled every day at 18:30 and `watch` on Mondays at 18:00; Tailscale Serve for the phone; the public demo on Render.
- **Known limits** and the roadmap: `docs/STATE.md`, "Known limits" and "On the roadmap".

## Git and GitHub

- The repository is on GitHub under the maintainer's account, **public** since 2026-11-26: https://github.com/soulipaco/oknos. Everything pushed is visible to anyone, so the guard below matters more than ever.
- Commits land on `main` through a short branch: commit there, fast-forward `main`, delete the branch. `git push` follows **only when the maintainer asks**.
- **Releases** (since 2026-12-03, `docs/DEVELOPING.md` "Making a release"): what lands goes under `## [Unreleased]` in `CHANGELOG.md`; a release moves it into a `## [X.Y.Z]` entry, bumps `pyproject.toml` and `src/oknos/__init__.py` (`tests/test_health.py` checks they agree with the changelog's newest release), remakes the README's pictures and diagrams when the screens changed, then tags `vX.Y.Z` and publishes a GitHub Release with the entry as notes. Tagging and publishing happen **only with the maintainer's yes**.
- **Outside contributions** (2026-11-26): `CONTRIBUTING.md` (content and code, the checks, the rules, the fork-and-PR flow), issue forms in `.github/ISSUE_TEMPLATE/` (bug, content error, idea), `.github/pull_request_template.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1) and `SECURITY.md` (GitHub's private vulnerability reporting, turned on). Discussions are on; the repository has topics and a `content` label.
- **CI** (`.github/workflows/ci.yml`) runs on every push and pull request, on Ubuntu and Windows: the guard, `uv run pytest` and `uv run oknos validate content/open`. The tests need nothing from `content/private/`, `learner/` or a signed-in agent. See the result with `gh run list`, and a failure with `gh run view <id> --log-failed`.
- **The guard** (`uv run oknos guard`, `src/oknos/guard.py`) fails if git tracks anything under `learner/` or `content/private/`, or a file holding a local user path (`C:\Users\<name>`, `/home/<name>`, an agent's temp folder). Write a placeholder such as `C:\Users\you` instead. The tests and CI run it, and so does the pre-push hook in `.githooks/`, which `git config core.hooksPath .githooks` turns on (the `setup` skill does this).
- **Made public on 2026-11-26**, after:
  - the public-repo check (phase 6 step 5): nothing from `learner/` or `content/private/` ever committed, no keys, every open pack, the shipped voice, podcasts and films under CC BY-SA 4.0, MIT for code;
  - the history rewritten with the maintainer's yes (`git filter-repo`): every commit's e-mail is the GitHub no-reply address (`84861921+soulipaco@users.noreply.github.com`, also this repo's `user.email`), and the Windows user name in three old doc revisions became `C:\Users\you`; file contents unchanged;
  - the README and SPEC name the real repository (which also lets the coach's one star ask happen), and the README has a "Without an agent" part, with `docs/MANUAL.md` for running it by hand.
  - The social preview is uploaded (checked 2026-12-06: GitHub's copy is the same file as `docs/brand/social-preview.png`). GitHub keeps its own copy, so it is uploaded again (Settings → General → Social preview) only when `scripts/readme_images.py` makes a different one.

## Two kinds of people use this repo

- **The maintainer** develops the app with an agent. Normal engineering conversation.
- **A learner** may have no technical background at all. They installed an agent, cloned this repo and said "set this up for me". With a learner: never ask them to edit a file, read a stack trace or choose between technical options. Do it yourself, verify it worked, and tell them in plain language what to click.

If it is unclear which one you are talking to, ask once.

## Skills

The canonical copy of each skill is in `.agents/skills/<name>/SKILL.md`. `.claude/skills/<name>/SKILL.md` only points to it, and `tests/test_skills.py` keeps the two in step. The coach skills share `docs/COACHING.md`.

- `setup`: "set this up for me". Installs uv, starts the app, checks health and makes the desktop shortcut. See `.agents/skills/setup/SKILL.md`.
- `import-material`: "import my old project / this book". Writes a mapping, runs `oknos import` into `content/private/`, and checks the report. See `.agents/skills/import-material/SKILL.md`.
- `coach`: "coach", "how am I doing?". The check-in: profile on first run, report, marking, flags, 10–30 new items, the home-screen note. See `.agents/skills/coach/SKILL.md`.
- `capture`: "today in class we did…", or a letter or photo in `learner/inbox/`. Runs `oknos extract` first, then turns it into practice, with personal data replaced. See `.agents/skills/capture/SKILL.md`.
- `mark`: marks writing and speaking against the exam criteria into `learner/feedback/<id>.json`. See `.agents/skills/mark/SKILL.md`.
- `tutor`: "tutor", "role-play the landlord", "correct this". Live chat practice, also from a phone, ending in a log and review items. See `.agents/skills/tutor/SKILL.md`.
- `daily-prep`: tomorrow's content, run on a schedule or on request. Also sets up the schedule, after a yes. See `.agents/skills/daily-prep/SKILL.md`.
- `watch`: exam and course dates from the official pages into `coach/watch.json`. See `.agents/skills/watch/SKILL.md`.
- `rebuild-imported`: "turn lesson 5 into exercises". Rebuilds raw OCR exercises into private items. See `.agents/skills/rebuild-imported/SKILL.md`.
- `plan`: "make me a plan", "when can I take the exam?". A week-by-week plan to a real session from `watch.json` and the real pace, with an honest verdict; re-planned at every check-in. See `.agents/skills/plan/SKILL.md`.
- `level-test`: "give me another A1 test". A new form of a level test of the book, checked twice and solved blind, into the learner's generated pack. See `.agents/skills/level-test/SKILL.md`.
- `mock-exam`: "give me a mock exam". A timed mock in the real format, then marks its writing and speaking. See `.agents/skills/mock-exam/SKILL.md`.
- `official-papers`: "set up the official papers", "resmî sınavları kur". Downloads the A2 + history past papers after a yes, converts each into items checked against the official key, and makes one mock per paper (`docs/OFFICIAL-PAPERS.md`). See `.agents/skills/official-papers/SKILL.md`.
- `write-chapter`: "write the chapters for lessons 10–15", "make the outline". The chapters read before each stage's practice: an outline, golden chapters, Sonnet drafts, Opus review. See `.agents/skills/write-chapter/SKILL.md` and `docs/LESSONS.md`.
- `podcast`: "make the podcast for this lesson", "bu dersin podcast'ini yap". Writes a chapter's podcast lesson as a script, checks it, says the characters it will spend, and renders the mp3 for the Podcast page. See `.agents/skills/podcast/SKILL.md` and `docs/PODCASTS.md`.

## Commands

The full list, with how the code is laid out, is in `docs/DEVELOPING.md`. The README is for learners and visitors, and its "Built and run by agents" part for developers (`docs/BUILT-WITH-AGENTS.md`); its diagrams come from `scripts/make_brand.py`, and its screenshots, hero, film preview and the social preview from `scripts/readme_images.py`, run in a fresh clone (`docs/DEVELOPING.md`, "The README's screenshots").

- `uv run oknos start`: runs the app in the background on `127.0.0.1:8642` (or the next free port) and opens the browser.
- `uv run oknos stop`: stops it.
- `uv run oknos health [--server] [--json]`: checks the install.
- `uv run oknos validate <pack>`: checks a content pack and explains any problems.
- `uv run oknos import <mapping> --source <folder>`: imports someone's own material as a private pack (`docs/IMPORTING.md`).
- `uv run oknos schema`: writes the pack JSON Schemas to `schemas/`.
- `uv run oknos report [--since 14d] [--words] [--only <sections>]`: the learner's record as one JSON document. This is the coach's only view of the database; `--only open_flags,pace` prints just those sections.
- `uv run oknos validate learner`: checks coach-written packs (including the Greek lint) and the coach's files.
- `uv run oknos words <pack> [--write] [--json <file>]`: lists the tappable words that find no meaning; `--write` maps inflected forms to their word in the pack's `glossary.json`.
- `uv run oknos reload`: makes the running app load new content and coach files.
- `uv run oknos voice status|build|sample`: the Greek voice made ahead of time (`docs/VOICE.md`).
- `uv run oknos podcast list|check <id>|render <id> [--wait]|material next|daily|weekly [--date]|prune|queue [add|first|drop <id>|run]|covers <id>|all [--write] [--backfill]`: podcast lessons (`docs/PODCASTS.md`); `covers` links a personal review to the lessons its items are taught in; `check` prints the characters a render will spend; `material` what a personal episode is written from; `queue` the ElevenLabs queue; ffmpeg must be installed.
- `uv run oknos raw <pack> --unit <id>`: shows the raw imported exercises of one lesson.
- `uv run --group speech oknos transcribe`: transcribes speaking recordings locally.
- `uv run oknos run <daily-prep|watch>` and `uv run oknos schedule list|add|remove|repair`: scheduled coach runs. Set them up only after the learner says yes. On Windows a task starts on battery, keeps going when unplugged and runs after a missed start (`windows_settings`, 2026-12-04, after a prep refused on battery); `list` names an older task without these and `repair` fixes it.
- `uv run oknos usage [--json]`: what the agent runs and chat turns cost, from `learner/usage.jsonl` (adds the runs already on disk first).
- `uv run oknos extract [<file>…] [--json] [--print] [--force]`: the text of the inbox files (or the files named), read locally and cached in `learner/extract/`; it lists what an agent must look at itself.
- `uv run python scripts/simulate.py`: simulates two weeks of use in a throwaway learner folder and prints the scheduler, home and readiness numbers.
- `OKNOS_MOCK_SPEED=30 uv run oknos start --foreground`: development only; mock-exam time passes 30 times faster, to check the timing.
- `uv run oknos shortcut`: creates the desktop launcher.
- `uv run pytest`: runs the tests.
- `uv run oknos start --foreground`: runs the server in the terminal, for development.
- `uv run oknos guard [--rev <commit>]`: checks that git tracks nothing private (learner data, private content, local user paths).

## Guardrails

- **Local only.** No accounts in the app, no telemetry, no cloud services that hold learner data or content. The app runs on `localhost` and all learner data stays on the machine. There are two exceptions, both opt-in and off until the learner says yes:
  - **The learner's own devices**, through a private network (Tailscale Serve, `docs/HOSTING.md`). The app still listens on `127.0.0.1` only, and answers only by names an attacker cannot point at it (an IP address, `localhost`, `*.ts.net`, or `OKNOS_ALLOWED_HOSTS`; `src/oknos/hosts.py`, 2026-12-04, against DNS rebinding; the demo skips it), nothing is hosted, and the network's provider cannot read the traffic. Never publish the app to the internet: no Tailscale Funnel, no public tunnel, no port forwarding. `oknos start` and `oknos health` only read `tailscale serve status`, never change it.
  - **The public demo** (2026-11-29, live since 2026-11-30 at https://oknos-demo.onrender.com, linked from the README; `docs/DEVELOPING.md` "The public demo"): a separate copy on Render's free plan (`render.yaml`, `deploy/demo/`), built from this repository without `learner/` or `content/private/`, with a simulated demo learner and the open content only, in demo mode (`OKNOS_DEMO`: one shared learner, nothing a visitor types kept, a fresh learner every day). It holds no learner's data and never runs from a real `learner/` folder or with `content/private/`. A learner's own install is never published.
  - **The voice services** (`docs/SPEC.md` §9, `docs/VOICE.md`): Azure Speech, Google Cloud Text-to-Speech, Gemini TTS and ElevenLabs (podcasts only, paid) and OpenAI on the learner's own account and key (`learner/secrets.env`, each key sent only to its own service), and edge-tts, which needs no key but also `"edge_tts_ok": true` in the profile. They are sent the Greek content text only, never learner data (answers, writing, recordings, captured documents, progress). edge-tts gets nothing from `learner/`, not even the coach's own packs; a keyed service may voice those, as the coach writes them without personal data. The clips made for a learner stay in `learner/voice/`; only the open content's clips are shipped (`content/open-voice/`, made by the maintainer from open text).
- **The coach writes files, never the database.** It reads `oknos report`; the app takes in what it writes (`docs/COACHING.md` §7).
- **Never commit learner data or private content.** `learner/` and `content/private/` are gitignored and must stay that way. Do not move anything out of them into tracked paths.
- **Copyright.** Tracked content must be original to this project or openly licensed, with the licence recorded in the pack manifest. Textbook scans, OCR of commercial books, publisher audio and past exam papers belong in `content/private/` only.
- **The app must work without an agent running.** The agent prepares content and feedback ahead of time; the daily study session is the web app alone.
- **Few dependencies.** Every dependency is one more thing that can fail on a stranger's laptop. Add one only when it clearly earns its place.
- **Greek text is UTF-8 everywhere**, including on Windows consoles and in SQLite.
