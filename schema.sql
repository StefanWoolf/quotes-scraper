CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY,
 url TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('queued','running','done','failed')),
 created INTEGER NOT NULL DEFAULT (unixepoch()),
 result TEXT,
 error TEXT
);
