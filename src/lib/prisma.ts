import { PrismaClient } from "@/generated/prisma";
import { assertProductionRuntimeConfig } from "@/lib/appConfig";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };
const databaseUrl = process.env.DATABASE_URL ?? "";

if (process.env.VITEST !== "true") {
  assertProductionRuntimeConfig();
}

export const prisma = globalForPrisma.prisma || new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
