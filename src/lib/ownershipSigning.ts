import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

type OwnershipSecretOptions = {
  primaryEnvVar: string;
  fallbackEnvVars?: string[];
};

function resolveOwnershipSecret({
  primaryEnvVar,
  fallbackEnvVars = [],
}: OwnershipSecretOptions): string {
  const configured = [primaryEnvVar, ...fallbackEnvVars]
    .map((envVar) => process.env[envVar]?.trim())
    .find((value) => Boolean(value));

  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") {
    return "dev-book-owner-secret";
  }

  throw new Error(`Missing required environment variable: ${primaryEnvVar}`);
}

export function signOwnershipToken(
  options: OwnershipSecretOptions,
  resourceId: string,
  ownerTokenSalt: string
): string {
  return createHmac("sha256", resolveOwnershipSecret(options))
    .update(`${resourceId}:${ownerTokenSalt}`)
    .digest("hex");
}

export function matchesOwnershipToken(expected: string, actual: string | null): boolean {
  if (!actual) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);

  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, actualBuffer);
}
