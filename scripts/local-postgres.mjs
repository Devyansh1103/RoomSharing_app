// Development/test helper: runs a real PostgreSQL server from the `embedded-postgres`
// devDependency, so contributors and CI do not need Docker or a system install.
// NOT for production. Production uses managed PostgreSQL via DATABASE_URL (TRD §15).
import EmbeddedPostgres from "embedded-postgres";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

/** pg_ctl from the platform package embedded-postgres installed (e.g. @embedded-postgres/windows-x64). */
async function pgCtlPath() {
  const platform = process.platform === "win32" ? "windows" : process.platform;
  const binaries = await import(`@embedded-postgres/${platform}-${process.arch}`);
  return binaries.pg_ctl;
}

/** Local-only credentials for a server bound to 127.0.0.1. Not a secret. */
const LOCAL_USER = "roomsharing";
const LOCAL_PASSWORD = "roomsharing-local";

/** @param {{ port: number, database: string }} options */
export function connectionUrl({ port, database }) {
  return `postgresql://${LOCAL_USER}:${LOCAL_PASSWORD}@127.0.0.1:${port}/${database}`;
}

/** @returns {Promise<number>} */
export async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/**
 * Starts a PostgreSQL cluster.
 * - `persistent: true` keeps data in `databaseDir` between runs (local development).
 * - Otherwise a throwaway cluster is created in a temp folder and deleted on stop (tests).
 */
/**
 * @param {{ port: number, database: string, databaseDir?: string, persistent?: boolean, quiet?: boolean }} options
 * @returns {Promise<{ url: string, stop: () => Promise<void> }>}
 */
export async function startLocalPostgres({
  databaseDir,
  port,
  database,
  persistent = false,
  quiet = true,
}) {
  const dir = databaseDir ?? (await mkdtemp(path.join(os.tmpdir(), "roomsharing-pg-")));
  const fresh = !existsSync(path.join(dir, "PG_VERSION"));
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: LOCAL_USER,
    password: LOCAL_PASSWORD,
    authMethod: "scram-sha-256",
    persistent,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    // io_method=sync: PostgreSQL 18's default I/O worker processes can outlive a
    // force-stopped server on Windows; synchronous I/O is plenty for dev/test.
    postgresFlags: ["-c", "listen_addresses=127.0.0.1", "-c", "io_method=sync"],
    onLog: quiet ? () => {} : (message) => console.log(message),
    onError: quiet ? () => {} : (error) => console.error(error),
  });

  if (fresh) await pg.initialise();
  await pg.start();

  if (fresh) {
    await pg.createDatabase(database);
  }

  return {
    url: connectionUrl({ port, database }),
    async stop() {
      // Graceful shutdown first (embedded-postgres force-kills on Windows).
      try {
        await promisify(execFile)(await pgCtlPath(), [
          "stop",
          "-D",
          dir,
          "-m",
          "fast",
          "-w",
          "-t",
          "30",
        ]);
      } catch {
        // Already stopped, or pg_ctl unavailable: fall through to the library's stop.
      }
      try {
        await pg.stop();
      } catch (error) {
        // Non-persistent stop also deletes the data dir; on Windows that can hit a
        // transient file lock. The server is already down at that point.
        if (error?.code !== "EBUSY" && error?.code !== "EPERM") throw error;
      }
      if (!persistent && !databaseDir) {
        await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(
          () => {},
        );
      }
    },
  };
}
