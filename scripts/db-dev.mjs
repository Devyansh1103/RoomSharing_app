// `npm run db:dev` — runs a persistent local PostgreSQL for development.
// Data lives in ./.data/postgres (git-ignored). Stop with Ctrl+C.
// Point DATABASE_URL in .env at the printed URL, then run `npm run db:migrate`.
import path from "node:path";
import { startLocalPostgres } from "./local-postgres.mjs";

const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
const databaseDir = path.resolve(".data/postgres");

const server = await startLocalPostgres({
  databaseDir,
  port,
  database: "roomsharing_dev",
  persistent: true,
  quiet: false,
});

console.log(
  `\nLocal PostgreSQL is running.\n  DATABASE_URL="${server.url}"\nPress Ctrl+C to stop.\n`,
);

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await server.stop();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
