-- Verification fixture: Wrangler/D1 file execution must roll back the first
-- statement when the second statement violates AtomicGuard.ok.
INSERT INTO "AtomicGuard" ("id", "ok") VALUES ('atomic_file_first', 1);
INSERT INTO "AtomicGuard" ("id", "ok") VALUES ('atomic_file_failure', 0);
