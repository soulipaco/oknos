"""Scheduled coach runs (SPEC §6): `oknos run <skill>` and `oknos schedule ...`.

`run` starts the learner's agent headless on one skill and always records the outcome in
learner/coach/runs.log, so a failed or crashed run shows on the home screen instead of
disappearing. `execute` is the same run for the app's Coach screen (src/oknos/jobs.py): one run at a time
(a lock in learner/coach/), writes limited to the learner folder and content/private/, the agent's last message
kept as the run's summary. `schedule` writes the operating system's entry that calls `run`, plus
learner/coach/schedule.json, which the app uses to notice runs that stopped happening.

The schedule is standing configuration on the learner's machine: the skills create it only
after the learner says yes.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from oknos import coachfiles, db, opencode, paths, runsteps, watchgate
from oknos import usage as usage_mod

SKILLS = ("daily-prep", "watch")          # the skills that can be scheduled
# The skills that can run headless (scheduled, or tapped on the app's Coach screen: src/oknos/actions.py).
RUNNABLE = ("daily-prep", "watch", "coach", "mark", "plan", "mock-exam", "capture", "podcast", "tutor")
ONLINE = ("daily-prep", "watch", "coach", "plan", "podcast")   # may read the web (exam pages, headlines, ideas)
TASK_PREFIX = "Oknos"
RUN_TIMEOUT_S = 45 * 60
LOCK_WAIT_S = 30 * 60
READ_TOOLS = ("Read", "Glob", "Grep")
# Only with `runs.app_steps: false` (the old way, where the agent runs the oknos steps itself): the subcommands a
# skill needs. `uv run oknos:*` let a run rewrite the tracked schemas (`oknos schema`, 2026-12-03 and 06) and
# could have stopped the app or changed the schedule; narrowed on 2026-12-06.
OKNOS_STEPS = ("report", "validate", "reload", "voice build", "podcast check", "podcast render", "podcast prune",
               "podcast material", "podcast list", "words", "extract")
RUN_COMMANDS = tuple(f"Bash(uv run {pre}oknos {sub}:*)" for sub in OKNOS_STEPS for pre in ("", "--no-sync ")) + (
    "Bash(uv run --group speech oknos transcribe:*)",)
# What a run may use at all (`--tools`): the rest of Claude Code's tools (subagents, workflows, schedules,
# worktrees, background tasks, PowerShell…) only made its context bigger and its runs longer.
RUN_TOOLS = ("Read", "Grep", "Glob", "Write", "Edit")
LIGHT = ("watch",)                      # runs a small model does well (copying dates from official pages)
STRONGEST = ("mock-exam", "level-test", "official-papers")   # always the agent's own (strongest) model
MODELS = ("opus", "sonnet", "haiku")
# Claude Code's aliases name older models (2.1.233, 2026-12-06: `haiku` is Haiku 4.5, `sonnet` Sonnet 5), so a run
# asks for the model by its full name, with the alias as the fallback when an older Claude Code lacks the name.
MODEL_IDS = {"opus": "claude-opus-5-5", "sonnet": "claude-sonnet-5-5", "haiku": "claude-haiku-5-5"}
# The oldest Claude Code that knows a model's full name. 2.1.233 refuses claude-opus-5-5 with a 400 ("2.1.280 or newer
# is required"), and --fallback-model does not catch that: on an older one the alias is asked for instead (2026-12-07).
MODEL_MIN_CLAUDE = {"opus": (2, 1, 280)}
EFFORTS = ("low", "medium", "high")
NEVER = ("Read(./learner/secrets.env)", "Read(learner/secrets.env)")
AGENTS = ("claude", "codex", "antigravity", "copilot", "opencode")
EXES = {"antigravity": "agy"}          # the agent's command-line program, where it is not the agent's own name
# Keys that would switch Antigravity from the learner's Google sign-in to the paid Gemini API: never passed on.
PAID_KEYS = ("GEMINI_API_KEY", "GOOGLE_API_KEY")
# GitHub Copilot is paid by AI credits (1 credit = $0.01, by tokens): the most one run may spend. Copilot refuses
# a cap under 30. A check-in on its auto model took cents in the probes (docs/DEVELOPING.md, "GitHub Copilot").
COPILOT_RUN_CREDITS = 300


def _lang_name(lang: str | None) -> str:
    return "Turkish (address the learner as 'sen')" if lang == "tr" else "English"


def prompt(skill: str, *, extra: str = "", lang: str | None = None, tapped: bool = False) -> str:
    who = ("The learner started this run by tapping a button on the app's Coach screen and is not watching it: never "
           "ask a question; anything that needs their answer goes into your summary as one line saying what is missing. "
           if tapped else
           "This is a scheduled run and nobody is watching: never ask a question, skip anything that needs the "
           "learner's answer. ")
    return (f"Run the {skill} skill: read .agents/skills/{skill}/SKILL.md and follow it. {who}"
            f"Write files only inside the learner folder ({learner_pattern()[0]}) and content/private/; never change "
            "anything else in the repository. "
            + (extra.strip() + " " if extra.strip() else "")
            + f"Finish with a short summary for the learner in {_lang_name(lang)}: 2 to 4 short lines of plain text, "
            "what you did and where they find it in the app, with no file paths or commands. After it you may add up "
            "to two lines, each exactly <<oknos {\"do\":\"open\",\"screen\":\"…\",\"arg\":null}>>, naming the app "
            "screen where the result is (home, book, lesson, practise, words, verbs, podcast, exam, writing, "
            "submission, progress; arg: a stage id, a submission id or an episode id, or null).")


def learner_pattern() -> tuple[str, str]:
    """The learner folder as Claude Code permission patterns: (for the prompt, for the rule)."""
    learner = paths.learner_dir()
    try:
        rel = learner.relative_to(paths.REPO_ROOT.resolve()).as_posix()
        return rel + "/", f"./{rel}/**"
    except ValueError:
        return str(learner), "//" + learner.as_posix().lstrip("/") + "/**"


def claude_tools(online: bool, commands: bool = False) -> list[str]:
    """What a headless run may do: read the repository, write only in the learner folder and the private
    content (both gitignored), and read the web only when the skill needs it. The app's own commands only in the
    old way (`commands`, `runs.app_steps: false`): otherwise the app runs them around the agent."""
    _, mine = learner_pattern()
    tools = [*READ_TOOLS, f"Write({mine})", f"Edit({mine})", "Write(./content/private/**)", "Edit(./content/private/**)",
             *(RUN_COMMANDS if commands else ())]
    return tools + (["WebFetch", "WebSearch"] if online else [])


def runs_settings(profile: dict | None = None) -> dict:
    """profile.json's `runs`: the model and the effort of a run, and whether the app does the oknos steps."""
    runs = (profile if profile is not None else _profile()).get("runs")
    return runs if isinstance(runs, dict) else {}


def app_steps(agent: str, profile: dict | None = None) -> bool:
    """The app runs the oknos steps around the agent: always for Codex, Antigravity and Copilot (they cannot run
    them), and for Claude Code unless `runs.app_steps` is false (the rollback switch, 2026-12-06)."""
    return agent != "claude" or runs_settings(profile).get("app_steps", True) is not False


def run_model(skill: str, profile: dict | None = None) -> str | None:
    """The Claude Code model for a run: `runs.model_light` (default haiku) for the light ones, Opus for exams,
    `runs.model` (default sonnet) for the rest. Sonnet is the default since a blind review
    of the same daily prep by Opus 5, Sonnet 5.5 and Haiku 5.5 on 2026-12-06 ranked Sonnet's exercises first
    (docs/AGENT-PLANS.md, "Which model writes the exercises best")."""
    if skill in STRONGEST:
        return "opus"  # by name: the agent's default turned out to be Opus 5, not 5.5 (2026-12-07)
    r = runs_settings(profile)
    model = r.get("model_light", "haiku") if skill in LIGHT else r.get("model", "sonnet")
    return model if isinstance(model, str) and model.strip() else None


def run_effort(skill: str, profile: dict | None = None) -> str | None:
    """How hard the model thinks (`--effort`): `runs.effort` (default medium), low for the light runs, the agent's
    own default for exams."""
    if skill in STRONGEST:
        return None
    if skill in LIGHT:
        return "low"
    effort = runs_settings(profile).get("effort", "medium")
    return effort if effort in EFFORTS else None


_found: dict[str, str | None] = {}
_claude_version: dict[str, tuple[int, ...] | None] = {}


def claude_version(exe: str) -> tuple[int, ...] | None:
    """Claude Code's version as numbers (2, 1, 233), from `claude --version`; None if it cannot be read."""
    if exe not in _claude_version:
        try:
            out = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=20,
                                 creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0).stdout
            m = re.search(r"(\d+)\.(\d+)\.(\d+)", out or "")
            _claude_version[exe] = tuple(int(x) for x in m.groups()) if m else None
        except (OSError, subprocess.SubprocessError):
            _claude_version[exe] = None
    return _claude_version[exe]


def claude_model_args(model: str | None, exe: str) -> list[str]:
    """`--model` for Claude Code: the full name (claude-opus-5-5), with the alias as the fallback; the alias alone
    when this Claude Code is too old for the full name (it says so in `oknos health`: run `claude update`)."""
    if not model:
        return []
    if model not in MODEL_IDS:
        return ["--model", model]
    need, have = MODEL_MIN_CLAUDE.get(model), claude_version(exe)
    if need and have and have < need:
        return ["--model", model]
    return ["--model", MODEL_IDS[model], "--fallback-model", model]


def find_agent(agent: str) -> str | None:
    """The agent's executable. The official installers put it in ~/.local/bin (Claude Code) or the
    npm folder, which a scheduled task's PATH often lacks, so those are checked too; the Codex desktop app
    (Windows Store) keeps its command-line program inside the app's own folder."""
    if agent in _found:
        return _found[agent]
    if agent == "opencode":  # the real program before a .cmd stand-in (src/oknos/opencode.py)
        exe = opencode.find()
        if exe:
            _found[agent] = exe
        return exe
    name = EXES.get(agent, agent)
    exe = shutil.which(name)
    if exe and "copilot-shim" in exe.replace("\\", "/").lower():
        exe = None  # VS Code's stand-in for `copilot`, which only says how to install the real one
    if not exe:
        home = Path.home()
        names = [f"{name}.exe", f"{name}.cmd", name] if os.name == "nt" else [name]
        folders = [home / ".local" / "bin", home / ".claude" / "local", Path(os.environ.get("APPDATA", home)) / "npm",
                   home / ".npm-global" / "bin", Path("/usr/local/bin"), Path("/opt/homebrew/bin"),
                   Path(os.environ.get("LOCALAPPDATA", home)) / "agy" / "bin",          # Antigravity's installer (Windows)
                   Path(os.environ.get("LOCALAPPDATA", home)) / "GitHubCopilotCLI"]    # Copilot CLI's (winget)
        exe = next((str(folder / name) for folder in folders for name in names if (folder / name).is_file()), None)
    if not exe and agent == "codex" and os.name == "nt":
        exe = _codex_store_app()
    if exe:
        _found[agent] = exe  # a missing agent is looked for again next time (it may be installed meanwhile)
    return exe


def _codex_store_app() -> str | None:
    try:
        out = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
             "(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation"],
            capture_output=True, text=True, timeout=8, creationflags=subprocess.CREATE_NO_WINDOW)
        place = out.stdout.strip()
        exe_path = Path(place) / "app" / "resources" / "codex.exe"
        if place and exe_path.is_file():
            return str(exe_path)
    except (OSError, subprocess.SubprocessError):
        pass
    return None


def _profile() -> dict:
    try:
        data = json.loads(paths.profile_path().read_text(encoding="utf-8-sig"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def runs_agent(explicit: str | None = None, profile: dict | None = None, *, scheduled: bool = False) -> str | None:
    """The agent a run uses: the one asked for, else the learner's choice for runs (Settings → Agents,
    `runs.agent`), else Claude Code, else Codex. Claude Code stays the default because Codex's quota is not
    always there (the maintainer, 2026-12-02); a learner who wants the ChatGPT plan to carry the long runs
    chooses Codex. Antigravity (experimental) runs only when chosen, and never for a scheduled run unless asked
    for by name: its weekly quota is small (docs/DEVELOPING.md, "Antigravity"). GitHub Copilot runs only when
    chosen, as it is paid by AI credits (each run capped at COPILOT_RUN_CREDITS). OpenCode too runs only when chosen,
    and, like Antigravity, never for a scheduled run unless asked for by name: a free model's limit is unpublished
    (docs/DEVELOPING.md, "OpenCode")."""
    if explicit:
        return explicit
    profile = _profile() if profile is None else profile
    chosen = (profile.get("runs") or {}).get("agent")
    if scheduled and chosen in ("antigravity", "opencode"):
        chosen = None
    for agent in [chosen, "claude", "codex"]:
        if agent in AGENTS and find_agent(agent):
            return agent
    return None


def agent_command(agent: str, skill: str, text: str | None = None, *, online: bool | None = None,
                  deny: tuple[str, ...] = (), result_file: Path | None = None) -> list[str] | None:
    """The headless command line for an agent, or None if it is not installed."""
    text = text or prompt(skill)
    override = paths.env("AGENT_CMD")  # tests and unusual installs: a JSON list
    if override:
        return [*json.loads(override), text]
    exe = find_agent(agent)
    if not exe:
        return None
    if agent == "claude":
        online = skill in ONLINE if online is None else online
        commands = not app_steps("claude")
        tools = [*RUN_TOOLS, *(["Bash"] if commands else []), *(["WebFetch", "WebSearch"] if online else [])]
        model, effort = run_model(skill), run_effort(skill)
        # No --permission-mode acceptEdits: it would allow edits anywhere in the folder. In print mode a tool
        # that is not allowed is refused, so the Write/Edit patterns below are the limit (checked 2026-12-02).
        return [exe, "-p", text, "--output-format", "stream-json", "--verbose", "--disable-slash-commands",
                "--strict-mcp-config", "--tools", ",".join(tools),
                *claude_model_args(model, exe),
                *(["--effort", effort] if effort else []),
                "--allowedTools", *claude_tools(online, commands), "--disallowedTools", *NEVER, *deny]
    if agent == "codex":
        online = skill in ONLINE if online is None else online
        effort = run_effort(skill)
        return [exe, "exec", *codex_flags(online), *(["-c", f'model_reasoning_effort="{effort}"'] if effort else []),
                *(["-o", str(result_file)] if result_file else []), text]
    if agent == "antigravity":
        online = skill in ONLINE if online is None else online
        return [exe, "-p", text, *agy_flags(online)]
    if agent == "copilot":
        online = skill in ONLINE if online is None else online
        return [exe, "-p", text, *copilot_flags(online)]
    if agent == "opencode":  # the prompt goes on stdin (execute): a long argument breaks through a .cmd stand-in
        return [exe, *opencode.BASE_FLAGS, "--archived", "-m", opencode.model_for(_profile())]
    return None


def copilot_flags(online: bool) -> list[str]:
    """GitHub Copilot CLI's rules for a run (`copilot -p`), from the repository's root so it finds AGENTS.md and the
    skills. Its file access is limited to the working folder (and what --add-dir adds); a write needs an allow rule,
    and in -p mode anything not allowed is refused; deny rules win over every allow. So: writes only under the
    learner folder and content/private/, no shell at all (the app runs the oknos steps, as for Codex), never the
    keys file, the web only for the skills that read it. Checked on 2026-12-04 with copilot 1.0.120: writes next to
    the allowed folder, a denied read and every command were refused."""
    learner = paths.learner_dir().resolve()
    private = (paths.REPO_ROOT / "content" / "private").resolve()
    flags = ["--output-format", "json", "--no-ask-user", "--no-auto-update", "--disable-builtin-mcps",
             "--disallow-temp-dir", "--max-ai-credits", str(COPILOT_RUN_CREDITS),
             "--allow-tool", f"write({learner / '**'})", "--allow-tool", f"write({private / '**'})",
             "--deny-tool", "shell", "--deny-tool", "memory", "--deny-tool", f"read({learner / 'secrets.env'})",
             *(["--allow-tool", "url"] if online else ["--deny-tool", "url"])]
    try:
        learner.relative_to(paths.REPO_ROOT.resolve())
    except ValueError:
        flags += ["--add-dir", str(learner)]  # a learner folder elsewhere (OKNOS_LEARNER_DIR)
    return flags


def codex_flags(online: bool) -> list[str]:
    """Codex's sandbox narrowed like Claude's rules: the learner folder is the working folder and the only
    place it may write, with content/private/ added; the rest of the disk is readable. The network (and web
    search) only for the skills that read the web. Checked on Windows on 2026-12-02: a write next to the
    working folder is refused. (`--full-auto` is gone from Codex; it exits with "unexpected argument".)"""
    flags = ["--sandbox", "workspace-write", "-C", str(paths.learner_dir()), "--skip-git-repo-check", "--json",
             "-c", f"sandbox_workspace_write.network_access={'true' if online else 'false'}",
             "-c", f'web_search="{"live" if online else "disabled"}"']
    private = paths.REPO_ROOT / "content" / "private"
    if private.is_dir():
        flags += ["--add-dir", str(private)]
    return flags


def agy_settings(online: bool) -> dict:
    """Antigravity's rules for a run, given with --settings (they are never saved). Its own fences do not keep a
    headless run in its working folder: checked on 2026-12-02 (agy 1.5.17), it wrote next to the folder and in
    the repository in auto, accept-edits and default modes, and its terminal sandbox let a command write outside.
    Deny rules hold in every mode but name paths only (no regex, and deny outranks allow), so they list every
    entry of the repository except the learner folder and content/private/. No commands at all: the app runs the
    oknos steps, as for Codex. A new file outside the repository cannot be refused in advance; the app's check
    after the run (outside_writes) catches what lands in the repository."""
    learner = paths.learner_dir().resolve()
    deny = [f"read_file({(learner / 'secrets.env').as_posix()})", "command(*)", "mcp(*)", "execute_url(*)"]
    deny += [f"write_file({p.as_posix()})" for p in fenced_paths()]
    if not online:
        deny.append("read_url(*)")
    return {"permissions": {"deny": deny}}


def fenced_paths() -> list[Path]:
    """The repository's entries a run may not write: all but the way to the learner folder and content/private/."""
    root = paths.REPO_ROOT.resolve()
    learner = paths.learner_dir().resolve()
    keep = {root / "content" / "private"}
    try:
        learner.relative_to(root)
        keep.add(learner)
    except ValueError:
        pass
    out: list[Path] = []

    def walk(folder: Path) -> None:
        try:
            entries = sorted(folder.iterdir())
        except OSError:
            return
        for p in entries:
            if p in keep:
                continue
            if any(k.is_relative_to(p) for k in keep) and p.is_dir():
                walk(p)  # a folder on the way to an allowed one: fence its other entries
            else:
                out.append(p)

    walk(root)
    return out


def agy_flags(online: bool) -> list[str]:
    flags = ["--output-format", "stream-json", "--settings", json.dumps(agy_settings(online), ensure_ascii=False)]
    private = paths.REPO_ROOT / "content" / "private"
    if private.is_dir():
        flags += ["--add-dir", str(private)]
    return flags


def agy_env(env: dict | None = None) -> dict:
    """The environment for Antigravity: never a Gemini API key, so it uses the learner's own sign-in, not the paid API."""
    env = dict(os.environ if env is None else env)
    for key in PAID_KEYS:
        env.pop(key, None)
    return env


def agy_usage(exe: str | None = None) -> dict | None:
    """Antigravity's weekly quota now ({"left": 0.7, "reset": "…"}), read without a turn (`agy -p /usage`)."""
    exe = exe or find_agent("antigravity")
    if not exe:
        return None
    try:
        flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
        proc = subprocess.run([exe, "-p", "/usage", "--output-format", "json"], capture_output=True, timeout=60,
                              env=agy_env(), cwd=str(paths.learner_dir()) if paths.learner_dir().is_dir() else None,
                              stdin=subprocess.DEVNULL, creationflags=flags)
        data = json.loads(proc.stdout.decode("utf-8", "replace"))
        for group in ((data.get("command") or {}).get("data") or {}).get("groups") or []:
            for bucket in group.get("buckets") or []:
                if isinstance(bucket.get("remaining_fraction"), (int, float)):
                    return {"left": round(float(bucket["remaining_fraction"]), 3), "reset": bucket.get("reset_time")}
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError, AttributeError):
        pass
    return None


# ---------- the check after an Antigravity run ----------

def _git_state() -> dict[str, tuple[int, int]] | None:
    """What git sees as changed in the repository now (path -> mtime, size), or None if it cannot tell."""
    try:
        proc = subprocess.run(["git", "status", "--porcelain", "-z", "--untracked-files=all"], cwd=paths.REPO_ROOT,
                              capture_output=True, timeout=60,
                              creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
    except (OSError, subprocess.SubprocessError):
        return None
    if proc.returncode != 0:
        return None
    state: dict[str, tuple[int, int]] = {}
    parts = proc.stdout.decode("utf-8", "replace").split("\0")
    i = 0
    while i < len(parts):
        entry = parts[i]
        i += 1
        if len(entry) < 4:
            continue
        if entry[0] in "RC":
            i += 1  # a rename's old name follows
        rel = entry[3:]
        try:
            st = (paths.REPO_ROOT / rel).stat()
            state[rel] = (st.st_mtime_ns, st.st_size)
        except OSError:
            state[rel] = (0, -1)  # deleted
    return state


def outside_writes(before: dict | None, after: dict | None) -> list[str]:
    """The repository's files a run changed outside the learner folder and content/private/ (both gitignored,
    so normally git never lists them): what git lists now that it did not, or lists with another time or size."""
    if before is None or after is None:
        return []
    root = paths.REPO_ROOT.resolve()
    allowed = [root / "content" / "private", paths.learner_dir().resolve()]
    changed = [rel for rel, stamp in after.items() if before.get(rel) != stamp] + [rel for rel in before if rel not in after]
    return sorted({rel for rel in changed if not any((root / rel).is_relative_to(a) for a in allowed)})


# ---------- one agent run at a time ----------

def lock_file() -> Path:
    return coachfiles.coach_dir() / ".agent-run.lock"


def alive(pid: int | None) -> bool:
    if not isinstance(pid, int) or pid <= 0:
        return False
    if os.name == "nt":  # os.kill(pid, 0) would end the process on Windows
        import ctypes
        k32 = ctypes.windll.kernel32
        handle = k32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            return False
        try:
            code = ctypes.c_ulong()
            return bool(k32.GetExitCodeProcess(handle, ctypes.byref(code))) and code.value == 259  # STILL_ACTIVE
        finally:
            k32.CloseHandle(handle)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def lock_holder() -> dict | None:
    """Who runs now ({pid, skill, job, since}), or None. A lock left by a dead process does not count."""
    try:
        held = json.loads(lock_file().read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return held if alive(held.get("pid")) else None


def acquire(skill: str, job: str | None = None, wait_s: int = 0) -> bool:
    coachfiles.coach_dir().mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + wait_s
    while True:
        if lock_holder() is None:
            lock_file().unlink(missing_ok=True)
            try:
                fd = os.open(lock_file(), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            except FileExistsError:
                fd = None
            if fd is not None:
                with os.fdopen(fd, "w", encoding="utf-8") as f:
                    json.dump({"pid": os.getpid(), "skill": skill, "job": job, "since": db.now()}, f)
                return True
        if time.monotonic() >= deadline:
            return False
        time.sleep(10)


def release() -> None:
    try:
        held = json.loads(lock_file().read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return
    if held.get("pid") == os.getpid():
        lock_file().unlink(missing_ok=True)


# ---------- reading the log ----------

def read_events(log_file: Path, offset: int = 0) -> list[dict]:
    """The stream-json events Claude Code wrote into the log since `offset` (other lines are skipped)."""
    out = []
    try:
        with log_file.open("rb") as f:
            f.seek(offset)
            for raw in f:
                line = raw.decode("utf-8", "replace").strip()
                if line.startswith("{"):
                    try:
                        out.append(json.loads(line))
                    except json.JSONDecodeError:
                        pass
    except OSError:
        pass
    return out


def last_plain_line(log_file: Path, offset: int = 0) -> str | None:
    try:
        with log_file.open("rb") as f:
            f.seek(offset)
            lines = [l.decode("utf-8", "replace").strip() for l in f]
    except OSError:
        return None
    lines = [l for l in lines if l and not l.startswith("{") and not l.startswith("---")]
    return lines[-1] if lines else None


def activity(log_file: Path, offset: int = 0) -> str | None:
    """What the agent is doing now, from the last tool it used ("Read: COACHING.md")."""
    label = None
    for ev in read_events(log_file, offset):
        if ev.get("type") == "assistant":
            for block in (ev.get("message") or {}).get("content") or []:
                if block.get("type") == "tool_use":
                    inp = block.get("input") or {}
                    target = inp.get("file_path") or inp.get("command") or inp.get("pattern") or inp.get("url") or ""
                    name = block.get("name") or ""
                    if name in ("Read", "Write", "Edit") and target:
                        target = Path(str(target)).name
                    label = f"{name}: {str(target)[:80]}".rstrip(": ")
        elif ev.get("type") == "item.started":  # Codex (--json)
            label = _codex_label(ev.get("item") or {}) or label
        elif ev.get("event") == "step_update":  # Antigravity (stream-json)
            label = _agy_label(ev.get("step_update") or {}) or label
        elif ev.get("type") == "tool.execution_start":  # GitHub Copilot (--output-format json)
            label = copilot_label(ev.get("data") or {}) or label
        elif ev.get("type") == "tool_use" and "sessionID" in ev:  # OpenCode (--format json)
            label = opencode.label(ev.get("part") or {}) or label
    return label


def copilot_label(data: dict) -> str | None:
    """What a Copilot tool call does, in the words the other agents' labels use ("Read: COACHING.md")."""
    name = str(data.get("toolName") or "")
    raw = data.get("arguments")
    args = raw if isinstance(raw, dict) else {}
    if name == "view":
        return f"Read: {Path(str(args.get('path') or '')).name}".rstrip(": ")
    if name in ("apply_patch", "create", "edit", "str_replace_editor"):
        patch = raw if isinstance(raw, str) else str(args.get("input") or args.get("patch") or "")  # apply_patch: a string
        files = re.findall(r"\*\*\* (?:Add|Update|Delete) File: (.+)", patch) or [str(args.get("path") or "")]
        return f"Write: {', '.join(Path(f.strip()).name for f in files if f.strip())[:80]}".rstrip(": ")
    if name in ("glob", "rg", "grep"):
        return f"Search: {str(args.get('pattern') or '')[:80]}".rstrip(": ")
    if name == "web_fetch":
        return f"Web: {str(args.get('url') or '')[:80]}".rstrip(": ")
    if name == "skill":
        return f"Skill: {args.get('skill') or ''}".rstrip(": ")
    return name or None


def _agy_label(step: dict) -> str | None:
    if step.get("step_type") != "tool" or step.get("state") != "ACTIVE":
        return None
    name = str(step.get("tool_name") or "")
    params = (step.get("tool_info") or {}).get("parameters") or {}
    target = params.get("Path") or params.get("AbsolutePath") or params.get("TargetFile") or params.get("Query") or ""
    verb = {"read_file": "Read", "view_file": "Read", "write_file": "Write", "write_to_file": "Write", "edit_file": "Edit",
            "replace_file_content": "Edit", "multi_replace_file_content": "Edit", "search_web": "Web",
            "list_dir": "List", "grep_search": "Search", "find_by_name": "Search"}.get(name, name)
    if verb in ("Read", "Write", "Edit", "List") and target:
        target = Path(str(target)).name
    return f"{verb}: {str(target)[:80]}".rstrip(": ") or None


def _codex_label(item: dict) -> str | None:
    kind = item.get("type")
    if kind == "command_execution":
        command = " ".join(str(item.get("command") or "").split())
        if " -Command " in command:  # Codex on Windows wraps each command in PowerShell
            command = command.split(" -Command ", 1)[1].strip("'\" ")
        return f"Run: {command[:80]}"
    if kind == "file_change":
        names = [Path(str(c.get("path") or "")).name for c in item.get("changes") or []]
        return f"Write: {', '.join(n for n in names if n)[:80]}".rstrip(": ")
    if kind == "web_search":
        return f"Web: {str(item.get('query') or '')[:80]}".rstrip(": ")
    if kind == "mcp_tool_call":
        return f"{item.get('server') or ''} {item.get('tool') or ''}".strip() or None
    return None


# ---------- a run ----------

def execute(skill: str, agent: str | None = None, timeout: int = RUN_TIMEOUT_S, *, text: str | None = None,
            online: bool | None = None, deny: tuple[str, ...] = (), job: str | None = None,
            wait_lock: int = LOCK_WAIT_S, on_start=None, origin: str | None = None) -> dict:
    """Run one skill headless and log it (runs.log, the run's log file, and what it spent in usage.jsonl). Returns
    ok, detail, summary (the agent's last message), denied (writes the permission rules refused), log (relative),
    offset and usage (the line written to usage.jsonl)."""
    agent = runs_agent(agent) or "claude"
    log_dir = paths.log_dir() / "runs"
    log_dir.mkdir(parents=True, exist_ok=True)
    log_file = log_dir / f"{db.today().isoformat()}-{skill}.log"
    rel = log_file.relative_to(paths.learner_dir()).as_posix()
    result_file = log_dir / f".{job or skill}.last.txt"
    codex = agent == "codex" and not paths.env("AGENT_CMD")
    agy = agent == "antigravity" and not paths.env("AGENT_CMD")
    cop = agent == "copilot" and not paths.env("AGENT_CMD")
    oc = agent == "opencode" and not paths.env("AGENT_CMD")
    oc_text = None           # OpenCode's prompt, given on stdin
    usage: list[Path] = []   # Copilot's usage files (--usage-output-file), one per call: the AI credits spent
    text = text or prompt(skill, lang=_profile_lang())
    cmd = agent_command(agent, skill, text, online=online, deny=deny, result_file=result_file)
    out = {"ok": False, "detail": "", "summary": None, "denied": [], "log": rel, "offset": 0, "agent": agent}
    if agent in ("antigravity", "opencode"):
        out["outside"] = []
    if oc and cmd is not None:
        oc_text, out["model"] = text, cmd[cmd.index("-m") + 1]
    if cmd is None:
        out["detail"] = f"the agent '{agent}' was not found on this computer"
        coachfiles.append_run(skill, False, out["detail"])
        return out
    if not acquire(skill, job, wait_lock):
        held = lock_holder() or {}
        out["detail"] = f"another run was still going ({held.get('skill', '?')})"
        coachfiles.append_run(skill, False, out["detail"])
        return out
    try:
        started = time.monotonic()
        env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8", OKNOS_SCHEDULED_RUN=skill)
        if job:
            env["OKNOS_JOB"] = job
        result_file.unlink(missing_ok=True)
        with log_file.open("a", encoding="utf-8") as log:
            log.write(f"\n--- {db.now()} {skill} with {agent}{f' (job {job})' if job else ''} ---\n")
            log.flush()
            out["offset"] = log.tell()
            if on_start:
                on_start(rel, out["offset"])
            # The app does the oknos steps around the agent (runsteps.py): always for Codex, Antigravity and
            # Copilot, and for Claude Code unless runs.app_steps is false. A stand-in agent (tests) does none.
            steps = app_steps(agent) and not paths.env("AGENT_CMD")
            claude = agent == "claude" and steps
            out["steps"] = steps
            today_parts = ""
            if steps:
                made, digest = runsteps.prepare(skill, log)
                skip = None
                if skill == "daily-prep":
                    parts = runsteps.daily_parts(digest)
                    out["parts"] = parts
                    if parts["none_due"]:
                        skip = ("nothing is due today: " + parts["items"].get("why", "no exercises due")
                                + ", nothing to mark, no episode to write")
                    today_parts = "\n\n" + runsteps.parts_text(parts)
                if skill == "watch" and origin == "schedule":
                    go, why = watchgate.should_run(log)
                    if not go:
                        skip = why
                if skip:
                    log.write(f"[skipped] {skip}\n")
                    out |= {"ok": True, "skipped": skip, "summary": _skipped_summary(skill, _profile_lang()),
                            "detail": f"skipped: {skip}", "minutes": 0.0}
                    coachfiles.append_run(skill, True, f"skipped: {skip}")
                    return out
                if claude:
                    cmd[2] = cmd[2] + today_parts + runsteps.app_prompt(skill, made, "claude")
                if codex:  # its sandbox cannot start uv or Python: the app runs the oknos steps around it
                    cmd[-1] = codex_prompt(skill, cmd[-1], made) + today_parts
                if agy:
                    cmd[2] = codex_prompt(skill, cmd[2], made, agent="antigravity") + today_parts
                    env = agy_env(env)
                    out["quota_before"] = agy_usage(cmd[0])
                    before = _git_state()
                if cop:
                    cmd[2] = codex_prompt(skill, cmd[2], made, agent="copilot") + today_parts
                if oc:
                    oc_text = oc_text + today_parts + runsteps.app_prompt(skill, made, "opencode")
            if oc:  # its rules for this call only (src/oknos/opencode.py), and the check after it, as for Antigravity
                env = opencode.config_env(opencode.run_config(skill in ONLINE if online is None else online), env,
                                          project=True)
                before = _git_state()
            if cop:
                usage.append(log_dir / f".{job or skill}.usage-1.json")
                usage[0].unlink(missing_ok=True)
                cmd += ["--usage-output-file", str(usage[0])]
            run_start = time.time()
            code = (_call(cmd, env, log, timeout, cwd=paths.learner_dir()) if agent == "antigravity"
                    else _call(cmd, env, log, timeout, **({"stdin": oc_text} if oc else {})))
            if oc:
                code = _opencode_go_on(cmd, env, log, log_file, out, code, timeout)
            net = skill in ONLINE if online is None else online
            expect = skill == "daily-prep" and bool(((out.get("parts") or {}).get("items") or {}).get("due"))
            if steps and code == 0:  # the app's checks, and one round of fixes in the same conversation
                problems = runsteps.check(skill, run_start, log, expect_items=expect)
                again = None
                if problems:
                    fix = codex_fix_prompt(problems)
                    if claude and (session := _claude_session(log_file, out["offset"])):
                        again = [*cmd[:2], fix, *cmd[3:], "--resume", session]
                    elif codex and (session := _codex_session(log_file, out["offset"])):
                        # A resumed session keeps its working folder and sandbox; only the per-call settings again.
                        again = [cmd[0], "exec", "resume", session, *codex_flags(net)[4:10], "-o", str(result_file), fix]
                    elif agy and (session := _agy_conversation(log_file, out["offset"])):
                        again = [cmd[0], "-p", fix, "--conversation", session, *agy_flags(net)]
                    elif oc and (session := _opencode_session(log_file, out["offset"])):
                        again = [*cmd, "--session", session]
                    elif cop and (session := _copilot_session(log_file, out["offset"])):
                        usage.append(log_dir / f".{job or skill}.usage-2.json")
                        usage[1].unlink(missing_ok=True)
                        again = [cmd[0], "-p", fix, "--resume", session, *copilot_flags(net),
                                 "--usage-output-file", str(usage[1])]
                if again:
                    log.write(f"\n--- the app's checks found problems: one more round ---\n{problems}\n")
                    log.flush()
                    code = (_call(again, env, log, timeout, cwd=paths.learner_dir()) if agy
                            else _call(again, env, log, timeout, **({"stdin": fix} if oc else {})))
                    problems = runsteps.check(skill, run_start, log, expect_items=expect) if code == 0 else problems
                if problems:
                    out["problems"] = problems
            if agy or oc:
                out["outside"] = outside_writes(before, _git_state())
                if out["outside"]:
                    log.write("\n--- written outside the learner folder (left as it is, for you to look at) ---\n"
                              + "\n".join(out["outside"]) + "\n")
            if agy:
                out["quota_after"] = agy_usage(cmd[0])
            if cop:
                out["credits"] = copilot_credits(usage)
            if steps:
                out["app_steps"] = runsteps.after(skill, run_start, log, audio=code == 0 and not out.get("problems"))
    finally:
        release()
    minutes = round((time.monotonic() - started) / 60, 1)
    final, failure = None, None
    copilot_reply, copilot_tools = None, {}
    oc_texts: list[str] = []
    events = read_events(log_file, out["offset"])
    for ev in events:
        if "sessionID" in ev and ev.get("type") in ("step_start", "text", "tool_use", "step_finish", "error"):  # OpenCode
            part, kind = ev.get("part") or {}, ev.get("type")
            if kind == "text" and str(part.get("text") or "").strip():
                oc_texts.append(part["text"])
            elif kind == "tool_use":
                oc_texts = []   # what it said before a tool was thinking aloud
                refused = opencode.denied(part)
                if refused:
                    out["denied"].append(refused)
            elif kind == "step_finish" and part.get("reason") == "stop" and oc_texts:
                final, failure = "\n\n".join(oc_texts), None   # the last one wins: a fix round comes after the first
                oc_texts = []
            elif kind == "error":
                failure = str((ev.get("error") or {}).get("message") or "OpenCode failed")
            continue
        if "exitCode" in ev and ev.get("type") == "result" or str(ev.get("type", "")).startswith(
                ("session.", "assistant.", "tool.", "user.", "model.")):  # GitHub Copilot (--output-format json)
            data = ev.get("data") or {}
            kind = ev.get("type")
            if kind == "assistant.message" and str(data.get("content") or "").strip():
                copilot_reply = data["content"]
            elif kind == "tool.execution_start":
                copilot_tools[data.get("toolCallId")] = data
            elif kind == "tool.execution_complete" and not data.get("success"):
                message = str((data.get("error") or {}).get("message") or (data.get("result") or {}).get("content") or "")
                if "denied" in message.lower():
                    started_tool = copilot_tools.get(data.get("toolCallId")) or {}
                    args = started_tool.get("arguments") or {}
                    target = (args.get("path") or args.get("command") or args.get("url") or ""
                              if isinstance(args, dict) else " ".join(str(args).split()))
                    out["denied"].append(f"{started_tool.get('toolName') or 'tool'}: {str(target)[:160]}")
            elif kind == "session.error":
                failure = str(data.get("message") or "the session failed")
            elif kind == "result":  # the last one wins: a fix round comes after the first
                if ev.get("exitCode") in (0, None) and copilot_reply is not None:
                    final, failure = copilot_reply, None
                elif ev.get("exitCode") not in (0, None):
                    failure = failure or f"Copilot ended with exit code {ev.get('exitCode')}"
            continue
        if ev.get("type") == "turn.failed":  # Codex
            failure = str((ev.get("error") or {}).get("message") or "the turn failed")
        elif ev.get("type") == "error" and ev.get("message"):
            failure = str(ev["message"])
        elif ev.get("type") == "turn.completed" and failure and failure.startswith("Reconnecting"):
            failure = None  # Codex retried and went on
        if ev.get("type") == "result":
            if ev.get("is_error") or ev.get("subtype") != "success":
                failure = str(ev.get("result") or ev.get("subtype") or "")
            else:
                final = ev.get("result")
            for d in ev.get("permission_denials") or []:
                target = (d.get("tool_input") or {}).get("file_path") or (d.get("tool_input") or {}).get("command") or ""
                out["denied"].append(f"{d.get('tool_name')}: {str(target)[:160]}")
        if ev.get("event") == "result":  # Antigravity (the last one wins: a fix round comes after the first)
            res = ev.get("result") or {}
            if res.get("status") == "SUCCESS":
                final, failure = res.get("response") or "", None
            else:
                failure = str(res.get("error") or res.get("status") or "the turn failed")
        if ev.get("event") == "step_update":
            step = ev.get("step_update") or {}
            message = str(((step.get("tool_info") or {}).get("error") or {}).get("message") or "")
            if step.get("state") == "ERROR" and "deny rule" in message:
                target = ((step.get("tool_info") or {}).get("parameters") or {})
                target = target.get("Path") or target.get("CommandLine") or target.get("Url") or ""
                out["denied"].append(f"{step.get('tool_name')}: {str(target)[:160]}")
    if final is None and result_file.is_file():  # Codex: its last message
        final = result_file.read_text(encoding="utf-8", errors="replace").strip() or None
        result_file.unlink(missing_ok=True)
    if final is None and code == 0:
        final = last_plain_line(log_file, out["offset"])
    if failure is None and out.get("problems"):
        failure = "the app's checks still found problems: " + out["problems"].splitlines()[0]
    if failure is None and out.get("outside"):
        failure = "wrote outside the learner folder: " + ", ".join(out["outside"][:5])
    ok = code == 0 and failure is None
    if ok and skill == "watch" and out.get("steps"):
        watchgate.remember()   # the pages as this run saw them: the next scheduled check runs only on a change
    detail = f"exit={code} {minutes}min log={rel}"
    if not ok:
        last = failure or last_plain_line(log_file, out["offset"])  # usually says why ("Not logged in")
        if last:
            detail += f" last={' '.join(last.split())[:120]}"
    coachfiles.append_run(skill, ok, detail)
    out |= {"ok": ok, "detail": detail, "summary": final, "minutes": minutes}
    measured = usage_mod.measure(events, agent)
    if agent == "opencode" and out.get("model"):
        measured["model"] = out["model"]
        if opencode.free(out["model"]) and measured.get("measured"):
            measured["cost_basis"] = "free"
    out["usage"] = usage_mod.record(skill, agent, origin=origin or ("app" if job else "cli"), ok=ok,
                                    seconds=minutes * 60, measured=measured,
                                    credits=out.get("credits"), quota_before=out.get("quota_before"),
                                    quota_after=out.get("quota_after"),
                                    run_id=job or f"log:{log_file.name}:{out['offset']}")
    return out


def _call(cmd: list[str], env: dict, log, timeout: int, cwd: Path | None = None, stdin: str | None = None):
    try:
        flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
        if cwd is not None:
            cwd.mkdir(parents=True, exist_ok=True)
        feed = {"input": stdin.encode("utf-8")} if stdin is not None else {"stdin": subprocess.DEVNULL}
        return subprocess.run(cmd, cwd=cwd or paths.REPO_ROOT, env=env, stdout=log, stderr=subprocess.STDOUT,
                              timeout=timeout, creationflags=flags, **feed).returncode
    except subprocess.TimeoutExpired:
        return "timeout"
    except OSError as e:
        return f"could not start: {e}"


# ---------- the oknos steps of a Codex run ----------

def run_dir() -> Path:
    return coachfiles.coach_dir() / "run"


def codex_prompt(skill: str, text: str, made: list[str], agent: str = "codex") -> str:
    repo = paths.REPO_ROOT.as_posix()
    ready = "\n".join(f"- {m}" for m in made) or "- (nothing needed)"
    no_run = ("Your sandbox cannot start uv or Python, so never run `uv run …` or `python …`: the app does those steps. "
              if agent == "codex" else
              "You may not run any command in this run (no shell, no `uv run …`, no `python …`): the app does those "
              "steps. Write with your file tools only. " if agent == "copilot" else
              "You may not run any command in this run (no shell, no `uv run …`, no `python …`): the app does those "
              "steps. Never create or change a file outside the learner folder and content/private/, not even a "
              "scratch file: the app checks the repository afterwards and fails the run if you did. ")
    name = {"codex": "Codex", "copilot": "GitHub Copilot"}.get(agent, "Antigravity")
    where = ("Your working folder is the repository; you can write only in the learner folder, "
             f"{paths.learner_dir().as_posix()}, and in content/private/. " if agent == "copilot" else
             f"Your working folder is the learner folder, {paths.learner_dir().as_posix()}, the only place you can "
             "write, besides content/private/. ")
    return (f"{text}\n\nHOW THIS RUN WORKS ({name}). The repository is {repo}: every path in the skill and above is "
            f"relative to it (this skill's file: {repo}/.agents/skills/{skill}/SKILL.md). " + where
            + no_run +
            f"It has already run these for you; read the files:\n{ready}\n"
            "Where the skill says to run `oknos report`, read the report file above, once. Where it says to run "
            "`oknos validate`, `reload`, `voice build`, `podcast check`, `podcast render`, `podcast prune` or "
            "`transcribe`, skip it: the app validates when you finish and sends you any problems it finds, runs "
            "`oknos podcast check` on a script you write, then reloads, builds the voice and renders a new episode "
            "within the free quotas. Read only the parts of long files you need. "
            "Never read learner/secrets.env.")


def codex_fix_prompt(problems: str) -> str:
    return ("The app checked what you wrote and found these problems. Fix them in the files (same rules as before), "
            "then finish again with the short summary for the learner.\n\n" + problems[:6000])


def _claude_session(log_file: Path, offset: int) -> str | None:
    """The Claude Code session of a run (its init event), for the one round of fixes (`--resume`)."""
    for ev in read_events(log_file, offset):
        if ev.get("type") == "system" and ev.get("session_id"):
            return str(ev["session_id"])
    return None


SKIPPED = {
    "en": {"daily-prep": "Nothing to prepare today: enough new exercises are waiting for you, nothing waits to be "
                         "marked and the next episodes are there.",
           "watch": "The official exam pages have not changed since the last check: no new dates."},
    "tr": {"daily-prep": "Bugün hazırlanacak bir şey yok: seni bekleyen yeterince yeni alıştırma var, notlanacak bir "
                         "şey yok ve sıradaki bölümler hazır.",
           "watch": "Resmî sınav sayfaları son kontrolden beri değişmedi: yeni tarih yok."},
}


def _skipped_summary(skill: str, lang: str | None) -> str:
    return SKIPPED["tr" if lang == "tr" else "en"].get(skill, "Nothing to do today.")


def _agy_conversation(log_file: Path, offset: int) -> str | None:
    for ev in read_events(log_file, offset):
        if ev.get("event") == "init" and ev.get("conversation_id"):
            return str(ev["conversation_id"])
    return None


OPENCODE_GO_ON = ("OpenCode's service stopped you at a usage limit for a moment. Go on with the same task from where "
                  "you stopped, under the same rules, then finish with the short summary for the learner.")


def _opencode_go_on(cmd: list[str], env: dict, log, log_file: Path, out: dict, code, timeout: int):
    """A free model's `provider.free-limit` comes and goes (on 2026-12-06 a request was refused and a larger one a
    moment later was answered), so a run stopped by it goes on in the same session, at most twice: on the same model,
    then on the other free one. Returns the last exit code."""
    model = cmd[cmd.index("-m") + 1]
    for attempt in (model, opencode.fallback(model) or model):
        log.flush()
        events = read_events(log_file, out["offset"])
        if code == 0 or not events or not opencode.free_limit(events[-1]):
            return code
        session = _opencode_session(log_file, out["offset"])
        if not session:
            return code
        log.write(f"\n--- {attempt}: going on after a free usage limit ---\n")
        log.flush()
        again = list(cmd)
        again[again.index("-m") + 1] = attempt
        code = _call([*again, "--session", session], env, log, timeout, stdin=OPENCODE_GO_ON)
        out["model"] = attempt
    return code


def _opencode_session(log_file: Path, offset: int) -> str | None:
    for ev in read_events(log_file, offset):
        if ev.get("sessionID") and ev.get("type") in ("step_start", "text", "tool_use", "step_finish"):
            return str(ev["sessionID"])
    return None


def _copilot_session(log_file: Path, offset: int) -> str | None:
    for ev in read_events(log_file, offset):
        if ev.get("type") == "session.start" and (ev.get("data") or {}).get("sessionId"):
            return str(ev["data"]["sessionId"])
        if ev.get("type") == "result" and ev.get("sessionId"):
            return str(ev["sessionId"])
    return None


def copilot_credits(files: list[Path]) -> float | None:
    """The AI credits a Copilot run spent, from its usage files (totalNanoAiu: 10^9 nano = 1 credit = $0.01)."""
    total, seen = 0, False
    for f in files:
        try:
            total += int(json.loads(f.read_text(encoding="utf-8")).get("totalNanoAiu") or 0)
            seen = True
            f.unlink(missing_ok=True)
        except (OSError, json.JSONDecodeError, ValueError, TypeError, AttributeError):
            continue
    return round(total / 1e9, 2) if seen else None


def _codex_session(log_file: Path, offset: int) -> str | None:
    for ev in read_events(log_file, offset):
        if ev.get("type") == "thread.started" and ev.get("thread_id"):
            return str(ev["thread_id"])
    return None


def run(skill: str, agent: str | None = None, timeout: int = RUN_TIMEOUT_S) -> tuple[bool, str]:
    """A scheduled run (`oknos run <skill>`): waits for a run that is still going, then runs. Returns (ok, detail)."""
    res = execute(skill, agent, timeout, text=prompt(skill, lang=_profile_lang()))
    return res["ok"], res["detail"]


def _profile_lang() -> str | None:
    try:
        return json.loads(paths.profile_path().read_text(encoding="utf-8")).get("ui_lang")
    except (OSError, json.JSONDecodeError, AttributeError):
        return None


# ---------- the operating system's scheduler ----------

def _python_for_tasks() -> str:
    exe = Path(sys.executable)
    if os.name == "nt":
        w = exe.with_name("pythonw.exe")
        if w.exists():
            return str(w)  # no console window at 05:00
    return str(exe)


def _run_args(skill: str) -> list[str]:
    return [_python_for_tasks(), "-m", "oknos", "run", skill]


def task_name(skill: str) -> str:
    return f"{TASK_PREFIX} {skill}"


def _write_schedule(update) -> coachfiles.Schedule:
    current = coachfiles.schedule() or coachfiles.Schedule()
    update(current)
    coachfiles.coach_dir().mkdir(parents=True, exist_ok=True)
    (coachfiles.coach_dir() / "schedule.json").write_text(
        json.dumps(current.model_dump(exclude_none=True), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return current


def add(skill: str, every: str, at: str, day: str | None, agent: str) -> str:
    """Create the OS entry and record it. Returns a plain description of what was created."""
    if skill not in SKILLS:
        raise ValueError(f"only these skills can be scheduled: {', '.join(SKILLS)}")
    task = coachfiles.Task(every=every, at=at, day=day if every == "week" else None, created=db.now())
    args = _run_args(skill)
    if os.name == "nt":
        tr = " ".join(f'"{a}"' if " " in a else a for a in args)
        sc = ["/SC", "DAILY"] if every == "day" else ["/SC", "WEEKLY", "/D", day or "SUN"]
        cmd = ["schtasks", "/Create", "/F", "/TN", task_name(skill), "/TR", tr, *sc, "/ST", at]
        _check(subprocess.run(cmd, capture_output=True, text=True))
        windows_settings(skill)
        where = f"Windows Task Scheduler task '{task_name(skill)}'"
    elif sys.platform == "darwin":
        where = _launchd_add(skill, args, task)
    else:
        where = _cron_add(skill, args, task)
    _write_schedule(lambda s: (s.tasks.__setitem__(skill, task), setattr(s, "agent", agent)))
    when = f"every day at {at}" if every == "day" else f"every {day or 'SUN'} at {at}"
    return f"{where}: runs `oknos run {skill}` {when}"


def windows_settings(skill: str) -> None:
    """A task made by `schtasks /Create` will not start while a laptop runs on battery and stops a run when it is
    unplugged, and a start missed while the computer slept is simply lost: on 2026-12-04 the 18:30 prep was refused
    ("the operator or administrator has refused the request", 0x800710E0) because the laptop was on battery. So
    the task may start on battery, keeps going when unplugged, and runs as soon as it can after a missed start."""
    script = (f"$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries "
              f"-StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2); "
              f"Set-ScheduledTask -TaskName '{task_name(skill)}' -Settings $s | Out-Null")
    _check(subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                          capture_output=True, text=True, creationflags=subprocess.CREATE_NO_WINDOW))


def repair() -> str:
    """Give the Windows tasks already scheduled the settings `add` now gives (windows_settings)."""
    sched = coachfiles.schedule()
    skills = list(sched.tasks) if sched else []
    if os.name != "nt" or not skills:
        return "nothing to repair"
    for skill in skills:
        windows_settings(skill)
    return f"repaired {', '.join(task_name(s) for s in skills)}: they start on battery and after a missed start"


def windows_task_problems(skill: str) -> list[str]:
    """What keeps an existing Windows task from running when it should (older tasks lack windows_settings)."""
    proc = subprocess.run(["schtasks", "/Query", "/TN", task_name(skill), "/XML"], capture_output=True, text=True,
                          creationflags=subprocess.CREATE_NO_WINDOW)
    if proc.returncode != 0:
        return []
    xml = proc.stdout
    problems = []
    if "<DisallowStartIfOnBatteries>true" in xml or "<DisallowStartIfOnBatteries>" not in xml:
        problems.append("does not start while the laptop is on battery")
    if "<StopIfGoingOnBatteries>true" in xml or "<StopIfGoingOnBatteries>" not in xml:
        problems.append("stops when the laptop is unplugged")
    if "<StartWhenAvailable>true" not in xml:
        problems.append("skips a run missed while the computer was off or asleep")
    return problems


def remove(skill: str) -> str:
    if os.name == "nt":
        subprocess.run(["schtasks", "/Delete", "/F", "/TN", task_name(skill)], capture_output=True, text=True)
    elif sys.platform == "darwin":
        plist = _plist_path(skill)
        subprocess.run(["launchctl", "unload", str(plist)], capture_output=True)
        plist.unlink(missing_ok=True)
    else:
        _cron_write([l for l in _cron_read() if not l.endswith(f"# oknos {skill}")])
    _write_schedule(lambda s: s.tasks.pop(skill, None))
    return f"removed the scheduled {skill} run"


def describe() -> list[str]:
    sched = coachfiles.schedule()
    lines = []
    for skill, task in (sched.tasks.items() if sched else []):
        lines.append(f"{skill}: every {task.every if task.every == 'day' else task.day or 'SUN'} at {task.at} "
                     f"with {sched.agent} (since {task.created})")
        if os.name == "nt":
            q = subprocess.run(["schtasks", "/Query", "/TN", task_name(skill), "/FO", "LIST"],
                               capture_output=True, text=True)
            lines.append("  Windows task: " + ("present" if q.returncode == 0 else "MISSING"))
            for problem in windows_task_problems(skill) if q.returncode == 0 else []:
                lines.append(f"  it {problem}: `oknos schedule repair` fixes it")
    return lines or ["nothing is scheduled"]


def _check(proc: subprocess.CompletedProcess) -> None:
    if proc.returncode != 0:
        raise RuntimeError((proc.stderr or proc.stdout or "the scheduler refused").strip())


def _plist_path(skill: str) -> Path:
    return Path.home() / "Library" / "LaunchAgents" / f"org.oknos.{skill}.plist"


def _launchd_add(skill: str, args: list[str], task: coachfiles.Task) -> str:  # untested (no Mac yet)
    hour, minute = (int(x) for x in task.at.split(":"))
    interval = f"<key>Hour</key><integer>{hour}</integer><key>Minute</key><integer>{minute}</integer>"
    if task.every == "week":
        weekday = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].index(task.day or "SUN")
        interval += f"<key>Weekday</key><integer>{weekday}</integer>"
    arg_xml = "".join(f"<string>{a}</string>" for a in args)
    plist = _plist_path(skill)
    plist.parent.mkdir(parents=True, exist_ok=True)
    plist.write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" '
        '"http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>'
        f"<key>Label</key><string>org.oknos.{skill}</string>"
        f"<key>ProgramArguments</key><array>{arg_xml}</array>"
        f"<key>WorkingDirectory</key><string>{paths.REPO_ROOT}</string>"
        f"<key>StartCalendarInterval</key><dict>{interval}</dict></dict></plist>\n", encoding="utf-8")
    subprocess.run(["launchctl", "unload", str(plist)], capture_output=True)
    _check(subprocess.run(["launchctl", "load", str(plist)], capture_output=True, text=True))
    return f"launchd job {plist}"


def _cron_read() -> list[str]:
    proc = subprocess.run(["crontab", "-l"], capture_output=True, text=True)
    return proc.stdout.splitlines() if proc.returncode == 0 else []


def _cron_write(lines: list[str]) -> None:
    _check(subprocess.run(["crontab", "-"], input="\n".join(lines) + "\n", capture_output=True, text=True))


def _cron_add(skill: str, args: list[str], task: coachfiles.Task) -> str:  # untested (no Linux yet)
    hour, minute = (int(x) for x in task.at.split(":"))
    dow = "*" if task.every == "day" else str(["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].index(task.day or "SUN"))
    line = f"{minute} {hour} * * {dow} cd '{paths.REPO_ROOT}' && {' '.join(args)} # oknos {skill}"
    _cron_write([l for l in _cron_read() if not l.endswith(f"# oknos {skill}")] + [line])
    return "crontab entry"
