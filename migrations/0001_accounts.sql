CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE identities (
  provider TEXT NOT NULL CHECK (provider IN ('google', 'github')),
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, subject),
  UNIQUE (user_id, provider)
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX session_expiry ON sessions(expires);
CREATE INDEX user_sessions ON sessions(user_id);
CREATE TABLE challenges (
  state_hash TEXT PRIMARY KEY NOT NULL,
  browser_hash TEXT NOT NULL,
  provider TEXT NOT NULL,
  session_hash TEXT REFERENCES sessions(token_hash) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX challenge_expiry ON challenges(expires);
