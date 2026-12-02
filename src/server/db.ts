import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getServerEnv } from "./env";

/**
 * One PrismaClient per process (each client owns a connection pool). In development the
 * instance is kept on globalThis so hot reloads do not open a new pool every edit.
 * Created lazily so importing this module never requires a database (e.g. at build time).
 */
const globalForPrisma = globalThis as unknown as { __roomsharingPrisma?: PrismaClient };

export function getDb(): PrismaClient {
  if (globalForPrisma.__roomsharingPrisma) return globalForPrisma.__roomsharingPrisma;
  const { DATABASE_URL } = getServerEnv();
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: DATABASE_URL, connectionTimeoutMillis: 5_000 }),
    // Query logging is off: queries can contain personal data (TRD §9, PII-minimized logs).
    log: [],
  });
  globalForPrisma.__roomsharingPrisma = client;
  return client;
}

/** Test hook: drop the cached client (after disconnecting it). */
export async function resetDbForTests() {
  const client = globalForPrisma.__roomsharingPrisma;
  globalForPrisma.__roomsharingPrisma = undefined;
  await client?.$disconnect();
}
