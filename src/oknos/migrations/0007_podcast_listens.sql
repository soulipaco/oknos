-- What the learner has listened to (the UI redesign §3.3–3.4, 2026-12-12; src/oknos/listens.py).
-- One row per podcast episode: the place in it, for the rendering it was kept for, and the completion,
-- a record of its own. Listening is never an answer: nothing else reads this for mastery.

CREATE TABLE IF NOT EXISTS podcast_listens (
    episode_id        TEXT PRIMARY KEY,
    rendered          TEXT,                  -- the rendering the place belongs to (episode.json "rendered")
    position          REAL NOT NULL DEFAULT 0,
    listened_at       TEXT,                  -- played to the end, or marked listened; NULL: not listened
    listened_rendered TEXT,                  -- the rendering that was listened to
    updated_at        TEXT NOT NULL,
    rev               INTEGER NOT NULL DEFAULT 1
);
