import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { serverEnv } from "./env";

// One client per server process. Kept on globalThis so dev hot reload does not open new pools.
const cache = globalThis as unknown as { prisma?: PrismaClient };

/** True when a database is set up. The demo can run without one. */
export function hasDatabase() {
  return Boolean(serverEnv.DATABASE_URL);
}

/** The database client. Created on first use, so the demo never connects when it has no database. */
export function getDb(): PrismaClient {
  if (cache.prisma) return cache.prisma;
  if (!serverEnv.DATABASE_URL) throw new Error("DATABASE_URL is not set. See .env.example.");
  cache.prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: serverEnv.DATABASE_URL }) });
  return cache.prisma;
}
