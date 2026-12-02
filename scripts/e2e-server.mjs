// Starts everything the end-to-end tests need, isolated from local development data:
//   1. a fresh PostgreSQL in ./.data/e2e-postgres (wiped on every run),
//   2. the real migrations (`prisma migrate deploy`),
//   3. the production build via `next start` (run `npm run build` first).
// Used by playwright.config.ts as its webServer command.
import { spawn, execSync } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { startLocalPostgres } from "./local-postgres.mjs";

const APP_PORT = Number(process.env.E2E_PORT ?? 3100);
const PG_PORT = Number(process.env.E2E_PG_PORT ?? 54330);
const dataDir = path.resolve(".data/e2e-postgres");

await rm(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const db = await startLocalPostgres({
  databaseDir: dataDir,
  port: PG_PORT,
  database: "roomsharing_e2e",
  persistent: true,
});

const env = {
  ...process.env,
  NODE_ENV: "production",
  DATABASE_URL: db.url,
  APP_ORIGIN: `http://localhost:${APP_PORT}`,
  PRISMA_HIDE_UPDATE_MESSAGE: "1",
};

execSync("npx prisma migrate deploy", { env, stdio: "inherit" });

const nextBin = path.resolve("node_modules/next/dist/bin/next");
const app = spawn(process.execPath, [nextBin, "start", "-p", String(APP_PORT)], {
  env,
  stdio: "inherit",
});

let stopping = false;
async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  app.kill();
  await db.stop().catch(() => {});
  process.exit(code);
}
app.on("exit", (code) => void shutdown(code ?? 0));
process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));
