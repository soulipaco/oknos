"""What the learner has listened to: one row per podcast episode (the UI redesign §3.3–3.4, 2026-12-12).

Listened, in progress or unplayed, kept in the local database so the phone and the computer agree.
A completion is its own record, apart from the place in the episode: a late position update never
clears it, a replay keeps it, and only "Mark unplayed" takes it away. A new rendering of the episode
(`rendered` changes) starts the place again, and says the listened one was an earlier version.
Listening is never an answer: nothing here touches attempts, the review schedule or a lesson's mastery.
"""

from __future__ import annotations

import sqlite3

from oknos import db

STARTED = 5.0   # seconds: a place before this is not "in progress"
EVENTS = ("progress", "ended", "listened", "unplayed", "restore")


def _row(r: sqlite3.Row | None, rendered: str | None = None) -> dict:
    if r is None:
        return {"status": "unplayed", "position": 0.0, "listened_at": None, "rendered": None,
                "listened_rendered": None, "updated_at": None, "rev": 0}
    out = {k: r[k] for k in ("position", "listened_at", "rendered", "listened_rendered", "updated_at", "rev")}
    out["position"] = out["position"] or 0.0
    out["status"] = "listened" if out["listened_at"] else "in_progress" if out["position"] >= STARTED else "unplayed"
    return out


def status(row: dict, rendered: str | None) -> dict:
    """The row as the app shows it against the episode's current rendering: the place counts only for the
    rendering it was kept for, and a completion of an earlier rendering is marked `earlier`."""
    out = dict(row)
    if rendered and out.get("rendered") and out["rendered"] != rendered:
        out["position"] = 0.0
        if out["status"] == "in_progress":
            out["status"] = "unplayed"
    out["earlier"] = bool(out["listened_at"] and rendered and out.get("listened_rendered")
                          and out["listened_rendered"] != rendered)
    return out


def all_listens(conn: sqlite3.Connection) -> dict[str, dict]:
    try:
        return {r["episode_id"]: _row(r) for r in conn.execute("SELECT * FROM podcast_listens")}
    except sqlite3.OperationalError:
        return {}


def get(conn: sqlite3.Connection, pid: str) -> dict:
    return _row(conn.execute("SELECT * FROM podcast_listens WHERE episode_id=?", (pid,)).fetchone())


def record(conn: sqlite3.Connection, pid: str, event: str, position: float | None = None,
           rendered: str | None = None, listened_at: str | None = None) -> dict:
    """progress: the place (on pause, leaving, every few seconds of play); ended: played to its natural end;
    listened / unplayed: the learner's own marks; restore: put back what "Mark unplayed" took (Undo)."""
    if event not in EVENTS:
        raise ValueError(f"unknown event {event!r}")
    now = db.now()
    old = conn.execute("SELECT * FROM podcast_listens WHERE episode_id=?", (pid,)).fetchone()
    pos = max(0.0, float(position or 0.0))
    cur = _row(old)
    new = {"position": cur["position"], "listened_at": cur["listened_at"], "rendered": cur["rendered"],
           "listened_rendered": cur["listened_rendered"]}
    if event == "progress":
        new["position"] = pos
        new["rendered"] = rendered or cur["rendered"]
    elif event in ("ended", "listened"):
        new.update(position=0.0, listened_at=now, rendered=rendered or cur["rendered"],
                   listened_rendered=rendered or cur["rendered"])
    elif event == "unplayed":
        new.update(position=0.0, listened_at=None, listened_rendered=None)
    else:  # restore
        new.update(position=pos, listened_at=listened_at, rendered=rendered or cur["rendered"],
                   listened_rendered=(rendered or cur["rendered"]) if listened_at else None)
    with conn:
        conn.execute(
            "INSERT INTO podcast_listens(episode_id, rendered, position, listened_at, listened_rendered, updated_at, rev) "
            "VALUES (?, ?, ?, ?, ?, ?, 1) ON CONFLICT(episode_id) DO UPDATE SET rendered=excluded.rendered, "
            "position=excluded.position, listened_at=excluded.listened_at, listened_rendered=excluded.listened_rendered, "
            "updated_at=excluded.updated_at, rev=podcast_listens.rev + 1",
            (pid, new["rendered"], new["position"], new["listened_at"], new["listened_rendered"], now))
    return get(conn, pid)
