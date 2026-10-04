import { createRequire } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfigFromFile } from "@prisma/config";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await fs.rm(root, { recursive: true, force: true });
});

describe("patched Prisma config dependency", () => {
  it("loads an actual config through Prisma's c12 merger", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "ehon-prisma-config-"));
    roots.push(root);
    await fs.writeFile(path.join(root, "prisma.config.mjs"),
      'export default { schema: "./schema.prisma", migrations: { path: "./migrations" } };');
    const result = await loadConfigFromFile({ configRoot: root, configFile: "prisma.config.mjs" });
    expect(result.error).toBeUndefined();
    expect(result.config?.schema).toBe(path.join(root, "schema.prisma"));
  });

  it("merges circular graphs without stack exhaustion using Prisma's resolved dependency", () => {
    const requireHere = createRequire(import.meta.url);
    const requireConfig = createRequire(requireHere.resolve("@prisma/config"));
    const { deepmerge } = requireConfig("deepmerge-ts");
    const first: { value: string; self?: unknown } = { value: "first" };
    const second: { value: string; self?: unknown } = { value: "second" };
    first.self = first;
    second.self = second;
    const merged = deepmerge(first, second);
    expect(merged.value).toBe("second");
    expect(merged.self).toBe(merged);
  });
});
