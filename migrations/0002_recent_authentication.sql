-- Existing sessions can still sync, but must verify before linking or deleting.
ALTER TABLE sessions ADD COLUMN authenticated_at INTEGER NOT NULL DEFAULT 0;

-- Discard old challenges. Their intended operation cannot be established.
DELETE FROM challenges;
ALTER TABLE challenges ADD COLUMN intent TEXT NOT NULL DEFAULT 'login'
  CHECK (intent IN ('login','verify','link'));
