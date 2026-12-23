"""Exercise both migration paths against an isolated, in-memory database."""
from pathlib import Path
import sqlite3

scripts = sorted(Path("migrations").glob("*.sql"))
for populated in (False, True):
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys=ON")
    for script in scripts:
        if script.name.startswith("0005_") and populated:
            db.execute("INSERT INTO users VALUES ('existing',1)")
            db.commit()
            try:
                db.executescript(script.read_text())
            except sqlite3.IntegrityError:
                assert db.execute("SELECT id FROM users").fetchone() == ("existing",)
                assert db.execute("SELECT count(*) FROM identities").fetchone() == (0,)
                break
            raise AssertionError("populated pilot must stop before any account data is removed")
        db.executescript(script.read_text())
    if not populated:
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert "passkeys" in tables and "identities" not in tables
        db.execute("INSERT INTO users VALUES ('demo',1,'digest')")
        db.execute("INSERT INTO passkeys VALUES('key','demo','ref','handle','pub',0,1)")
        db.execute("DELETE FROM users")
        assert db.execute("SELECT count(*) FROM passkeys").fetchone() == (0,)
        assert db.execute("SELECT uid FROM erasures").fetchone() == ("demo",)
    db.close()
print("Empty migration, populated guard and deletion cascade OK")
