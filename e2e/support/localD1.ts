import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";

// Seeds the *local* D1 database that `next dev` binds through
// initOpenNextCloudflareForDev (wrangler.jsonc top-level `omoide-ehon-db`).
// `--local` is hard-coded: this helper must never reach a remote database.
const WRANGLER = path.join(
  process.cwd(),
  "node_modules",
  "wrangler",
  "bin",
  "wrangler.js",
);
const DATABASE = "omoide-ehon-db";

export function executeLocalD1<T = Record<string, unknown>>(sql: string): T[] {
  const result = spawnSync(
    process.execPath,
    [
      WRANGLER,
      "d1",
      "execute",
      DATABASE,
      "--local",
      "--json",
      "--command",
      sql,
    ],
    { encoding: "utf8", timeout: 60_000 },
  );
  if (result.status !== 0) {
    throw new Error(
      `wrangler d1 execute failed: ${result.stderr || result.stdout}`,
    );
  }
  const batches = JSON.parse(result.stdout) as Array<{ results: T[] }>;
  return batches.flatMap((batch) => batch.results);
}

export function isLocalD1Available(): boolean {
  try {
    executeLocalD1("SELECT 1 AS ok");
    return true;
  } catch {
    return false;
  }
}

/** CUID-shaped id so routes guarded by isValidId() accept it. */
export function testCuid(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = randomBytes(24);
  return `c${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("")}`;
}

/** Only for fixed, test-generated values; never pass user input. */
export function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}
