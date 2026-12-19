-- Store a public handle independent of the session credential.
ALTER TABLE sessions ADD COLUMN handle TEXT;
ALTER TABLE sessions ADD COLUMN agent TEXT NOT NULL DEFAULT 'Other';
ALTER TABLE sessions ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN proof TEXT;
ALTER TABLE challenges ADD COLUMN purpose TEXT;
UPDATE sessions SET handle=lower(hex(randomblob(16))), last_seen=authenticated_at;
CREATE UNIQUE INDEX session_handle ON sessions(handle);
CREATE INDEX session_idle ON sessions(last_seen);
CREATE TABLE activity (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  provider TEXT NOT NULL
);
CREATE INDEX activity_by_user ON activity(user_id,at DESC);
