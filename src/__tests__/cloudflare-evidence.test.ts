import { describe, expect, it, vi } from "vitest";
import {
  assertAuthenticatedAccount,
  assertD1DatabaseIdentity,
  assertR2BucketIdentity,
  assertRcloneRemoteAccount,
  putVerifiedR2Object,
  runJsonCommand,
} from "../../scripts/lib/cloudflare-evidence.mjs";

describe("Cloudflare cutover evidence", () => {
  it("binds authenticated Wrangler, D1, R2, and rclone identities", () => {
    expect(
      assertAuthenticatedAccount(
        { loggedIn: true, accounts: [{ id: "account-123", name: "Family" }] },
        "account-123"
      )
    ).toEqual({ id: "account-123", name: "Family" });
    expect(
      assertD1DatabaseIdentity(
        { uuid: "d1-123", name: "omoide-ehon-staging-db" },
        { databaseId: "d1-123", databaseName: "omoide-ehon-staging-db" }
      )
    ).toEqual({ databaseId: "d1-123", databaseName: "omoide-ehon-staging-db" });
    expect(
      assertR2BucketIdentity(
        { name: "omoide-ehon-staging-assets" },
        "omoide-ehon-staging-assets"
      )
    ).toEqual({ bucketName: "omoide-ehon-staging-assets" });
    expect(
      assertRcloneRemoteAccount(
        "[staging-r2]\ntype = s3\nprovider = Cloudflare\nendpoint = https://account-123.r2.cloudflarestorage.com\nsecret_access_key = XXX\n",
        "account-123"
      )
    ).toBe("https://account-123.r2.cloudflarestorage.com");
  });

  it("rejects caller labels that do not match live resource identities", () => {
    expect(() =>
      assertAuthenticatedAccount(
        { loggedIn: true, accounts: [{ id: "other-account" }] },
        "account-123"
      )
    ).toThrow("authenticated Cloudflare accounts");
    expect(() =>
      assertD1DatabaseIdentity(
        { uuid: "other-db", name: "omoide-ehon-staging-db" },
        { databaseId: "d1-123", databaseName: "omoide-ehon-staging-db" }
      )
    ).toThrow("D1 database ID mismatch");
    expect(() =>
      assertR2BucketIdentity({ name: "other-bucket" }, "omoide-ehon-staging-assets")
    ).toThrow("R2 bucket name mismatch");
    expect(() =>
      assertRcloneRemoteAccount(
        "endpoint = https://other-account.r2.cloudflarestorage.com\n",
        "account-123"
      )
    ).toThrow("rclone endpoint");
  });

  it("fails closed on non-JSON or unsuccessful command output", () => {
    const failedSpawn = vi.fn(() => ({ status: 1, stdout: "", stderr: "denied" }));
    expect(() =>
      runJsonCommand("wrangler", ["whoami", "--json"], {
        label: "Wrangler identity",
        spawn: failedSpawn,
      })
    ).toThrow("denied");

    const invalidSpawn = vi.fn(() => ({ status: 0, stdout: "not-json", stderr: "" }));
    expect(() =>
      runJsonCommand("wrangler", ["whoami", "--json"], {
        label: "Wrangler identity",
        spawn: invalidSpawn,
      })
    ).toThrow("non-JSON");
  });

  it("uploads the exact verified Buffer through Wrangler stdin", () => {
    const bytes = Buffer.from("verified-private-image");
    const spawn = vi.fn(
      (_command: string, _args: string[], _options: Record<string, unknown>) => ({
        status: 0,
        stdout: "ok",
        stderr: "",
      })
    );

    putVerifiedR2Object({
      wranglerScript: "C:/repo/node_modules/wrangler/bin/wrangler.js",
      bucket: "omoide-ehon-staging-assets",
      key: "books/book_1/cover.png",
      tier: "staging",
      bytes,
      cwd: "C:/repo",
      spawn: spawn as never,
    });

    const [command, args, options] = spawn.mock.calls[0];
    expect(command).toBe(process.execPath);
    expect(args).toContain("--pipe");
    expect(args).not.toContain("--file");
    expect(options.input).toBe(bytes);
    expect(options.shell).toBe(false);
  });
});
