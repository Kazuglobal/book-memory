import { spawnSync } from "node:child_process";

function commandFailure(label, result) {
  const detail =
    String(result?.stderr ?? "").trim() ||
    (result?.error instanceof Error ? result.error.message : "") ||
    `exit status ${String(result?.status ?? "unknown")}`;
  return new Error(`${label} failed: ${detail}`);
}

export function runTextCommand(
  command,
  args,
  { label, cwd = process.cwd(), env = process.env, input, spawn = spawnSync } = {}
) {
  if (!label) throw new Error("Command label is required");
  const result = spawn(command, args, {
    cwd,
    env,
    input,
    encoding: "utf8",
    windowsHide: true,
    shell: false,
  });
  if (result.status !== 0) throw commandFailure(label, result);
  return String(result.stdout ?? "");
}

export function runJsonCommand(command, args, options = {}) {
  const label = options.label ?? "JSON command";
  const stdout = runTextCommand(command, args, { ...options, label });
  try {
    return JSON.parse(stdout);
  } catch (error) {
    throw new Error(`${label} returned non-JSON output`, { cause: error });
  }
}

export function assertAuthenticatedAccount(payload, expectedAccountId) {
  if (payload?.loggedIn !== true || !Array.isArray(payload.accounts)) {
    throw new Error("Wrangler is not authenticated");
  }
  const account = payload.accounts.find(
    (candidate) => String(candidate?.id ?? "") === expectedAccountId
  );
  if (!account) {
    throw new Error(
      `Expected account ${expectedAccountId} is not present in authenticated Cloudflare accounts`
    );
  }
  return { id: expectedAccountId, name: String(account.name ?? "") };
}

export function assertD1DatabaseIdentity(payload, expected) {
  const info = Array.isArray(payload) ? payload[0] : payload;
  const databaseId = String(info?.uuid ?? info?.id ?? "");
  const databaseName = String(info?.name ?? "");
  if (databaseId !== expected.databaseId) {
    throw new Error(
      `D1 database ID mismatch: expected ${expected.databaseId}, received ${databaseId || "missing"}`
    );
  }
  if (databaseName !== expected.databaseName) {
    throw new Error(
      `D1 database name mismatch: expected ${expected.databaseName}, received ${databaseName || "missing"}`
    );
  }
  return { databaseId, databaseName };
}

export function assertR2BucketIdentity(payload, expectedBucketName) {
  const info = Array.isArray(payload) ? payload[0] : payload;
  const bucketName = String(info?.name ?? info?.bucketName ?? info?.bucket ?? "");
  if (bucketName !== expectedBucketName) {
    throw new Error(
      `R2 bucket name mismatch: expected ${expectedBucketName}, received ${bucketName || "missing"}`
    );
  }
  return { bucketName };
}

export function assertRcloneRemoteAccount(redactedConfig, expectedAccountId) {
  const match = String(redactedConfig).match(/^\s*endpoint\s*=\s*(\S+)\s*$/im);
  if (!match) throw new Error("rclone remote has no inspectable R2 endpoint");
  let endpoint;
  try {
    endpoint = new URL(match[1]);
  } catch (error) {
    throw new Error("rclone endpoint is not a valid URL", { cause: error });
  }
  const expectedHostname = `${expectedAccountId}.r2.cloudflarestorage.com`.toLowerCase();
  if (endpoint.protocol !== "https:" || endpoint.hostname.toLowerCase() !== expectedHostname) {
    throw new Error(
      `rclone endpoint is not bound to Cloudflare account ${expectedAccountId}`
    );
  }
  return endpoint.origin;
}

export function putVerifiedR2Object({
  wranglerScript,
  bucket,
  key,
  tier,
  bytes,
  cwd = process.cwd(),
  spawn = spawnSync,
}) {
  if (!Buffer.isBuffer(bytes)) throw new Error("Verified R2 upload bytes must be a Buffer");
  const result = spawn(
    process.execPath,
    [
      wranglerScript,
      "r2",
      "object",
      "put",
      `${bucket}/${key}`,
      "--env",
      tier,
      "--remote",
      "--pipe",
      "--content-type",
      "image/png",
      "--force",
    ],
    {
      cwd,
      input: bytes,
      encoding: "utf8",
      windowsHide: true,
      shell: false,
    }
  );
  if (result.status !== 0) throw commandFailure(`R2 upload for ${key}`, result);
}
