import { PrismaClient } from "@/generated/prisma";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };
const databaseUrl = process.env.DATABASE_URL ?? "";

if (databaseUrl.startsWith("prisma://") || databaseUrl.startsWith("prisma+postgres://")) {
  throw new Error(
    [
      "Invalid DATABASE_URL for this app.",
      "This repository uses a SQLite datasource and expects DATABASE_URL to start with `file:`.",
      "Update your environment to something like `file:./dev.db`, then run `npx prisma generate`.",
    ].join(" ")
  );
}

export const prisma = globalForPrisma.prisma || new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
