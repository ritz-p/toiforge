-- A short-lived opaque work item survives a failed R2 delete.
CREATE TABLE erasures (uid TEXT PRIMARY KEY NOT NULL, requested INTEGER NOT NULL);
CREATE INDEX erasures_due ON erasures(requested);
CREATE TRIGGER queue_erasure AFTER DELETE ON users BEGIN
  INSERT OR IGNORE INTO erasures VALUES(old.id,unixepoch()*1000);
END;
