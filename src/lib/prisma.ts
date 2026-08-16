// Use Prisma's WASM/driver-adapter build for workerd; the default Node
// entrypoint searches for a native OpenSSL query engine unavailable in Workers.
import { PrismaClient } from "@prisma/client/wasm.js";
import { PrismaD1 } from "@prisma/adapter-d1";
import { assertProductionRuntimeConfig } from "@/lib/appConfig";
import { getCloudflareEnv } from "@/lib/cloudflare";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

if (process.env.VITEST !== "true") {
  assertProductionRuntimeConfig();
}

function getRuntimeClient(): PrismaClient {
  const cloudflare = getCloudflareEnv();
  if (cloudflare?.DB) {
    // D1 is connectionless. A fresh adapter/client per operation avoids keeping
    // request-bound Cloudflare resources in module-level state across isolates.
    return new PrismaClient({ adapter: new PrismaD1(cloudflare.DB) });
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient();
  }
  return globalForPrisma.prisma;
}

/**
 * Preserve the existing `prisma.model.method()` API while resolving a D1-bound
 * client only when an operation begins. A top-level client cannot safely retain
 * a binding from one Cloudflare request for use by another request.
 */
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getRuntimeClient();
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
