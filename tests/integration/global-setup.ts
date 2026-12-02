import { execSync } from "node:child_process";
import type { TestProject } from "vitest/node";
// Plain JS helper (JSDoc-typed), shared with the e2e server script.
import { freePort, startLocalPostgres } from "../../scripts/local-postgres.mjs";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/**
 * Starts a throwaway PostgreSQL 18 server, applies the real migrations with
 * `prisma migrate deploy`, and hands the URL to the tests. Deleted afterwards.
 */
export default async function setup(project: TestProject) {
  const port = await freePort();
  const db = await startLocalPostgres({ port, database: "roomsharing_test" });
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: db.url, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
    stdio: "pipe",
  });
  project.provide("databaseUrl", db.url);
  return async () => {
    await db.stop();
  };
}
