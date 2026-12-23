-- Never silently orphan a populated pilot database. Export its histories
-- before switching to a fresh DB. No login by matching external identifiers.
CREATE TABLE require_empty_accounts (n INTEGER NOT NULL CHECK(n=0));
INSERT INTO require_empty_accounts SELECT count(*) FROM users;
DROP TABLE require_empty_accounts;
DROP TABLE challenges;
DROP TABLE identities;
ALTER TABLE users ADD COLUMN recovery_hash TEXT;
CREATE UNIQUE INDEX recovery_by_digest ON users(recovery_hash);
ALTER TABLE activity DROP COLUMN provider;

CREATE TABLE passkeys (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref TEXT UNIQUE NOT NULL,
  handle TEXT UNIQUE NOT NULL,
  publicKey TEXT NOT NULL,
  counter INTEGER NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX passkeys_by_account ON passkeys(user_id);
CREATE TABLE challenges (
  nonce TEXT PRIMARY KEY NOT NULL,
  session_hash TEXT REFERENCES sessions(token_hash) ON DELETE CASCADE,
  state TEXT NOT NULL,
  challenge TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX challenges_expiry ON challenges(expires);
