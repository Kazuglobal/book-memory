// An in-memory SQLite database with the real D1 migrations applied, behind the
// small part of the D1 binding API that src/lib uses (prepare/bind/first/all/
// run/batch). Tests that hand-roll SQL assertions cannot see constraint
// failures such as the partial unique index on Book (one isLatest book per
// interview); this runs the exact statements against the exact schema.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

type SqlValue = string | number | bigint | null | Uint8Array;

// node:sqlite ships with Node 22.5+, but the pinned @types/node (20.x) has no
// declarations for it; this is the part of DatabaseSync used here.
interface DatabaseSync {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...values: SqlValue[]): unknown;
    all(...values: SqlValue[]): unknown[];
    run(...values: SqlValue[]): { changes: number | bigint };
  };
}
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (location: string) => DatabaseSync;
};

export interface SqliteD1Statement {
  bind(...values: unknown[]): SqliteD1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface SqliteD1 {
  /** The D1-shaped binding to return from a mocked getD1(). */
  db: {
    prepare(sql: string): SqliteD1Statement;
    batch(statements: SqliteD1Statement[]): Promise<Array<{ meta: { changes: number } }>>;
  };
  /** Direct access for seeding and asserting. */
  sqlite: DatabaseSync;
}

function toSqlValue(value: unknown): SqlValue {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  return value as SqlValue;
}

export function createSqliteD1(): SqliteD1 {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const migrationsDir = path.join(process.cwd(), "migrations");
  for (const file of fs.readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort()) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }

  const prepare = (sql: string): SqliteD1Statement & { runSync(): { meta: { changes: number } } } => {
    let values: SqlValue[] = [];
    const statement = {
      bind(...bound: unknown[]) {
        values = bound.map(toSqlValue);
        return statement;
      },
      async first<T>() {
        return (sqlite.prepare(sql).get(...values) as T | undefined) ?? null;
      },
      async all<T>() {
        return { results: sqlite.prepare(sql).all(...values) as T[] };
      },
      runSync() {
        const result = sqlite.prepare(sql).run(...values);
        return { meta: { changes: Number(result.changes) } };
      },
      async run() {
        return statement.runSync();
      },
    };
    return statement;
  };

  return {
    sqlite,
    db: {
      prepare,
      // D1 batch() is one transaction: any failing statement rolls back all.
      async batch(statements) {
        sqlite.exec("BEGIN");
        try {
          const results = statements.map((statement) =>
            (statement as ReturnType<typeof prepare>).runSync()
          );
          sqlite.exec("COMMIT");
          return results;
        } catch (error) {
          sqlite.exec("ROLLBACK");
          throw error;
        }
      },
    },
  };
}
