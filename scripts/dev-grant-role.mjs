// DEVELOPMENT ONLY — grants or removes a staff role (Phase 12) so the listing review workflow can
// be tried locally and in end-to-end tests. There is no admin console yet (Phase 15). It refuses
// to run with NODE_ENV=production or against a non-local database; production grants need a
// reviewed, audited change outside this script.
//
//   node scripts/dev-grant-role.mjs <email> grant  [VERIFICATION_REVIEWER]
//   node scripts/dev-grant-role.mjs <email> revoke [VERIFICATION_REVIEWER]
import "dotenv/config";
import { pathToFileURL } from "node:url";
import pg from "pg";

const ROLES = ["VERIFICATION_REVIEWER"];

/**
 * @param {{ databaseUrl: string, email: string, action: "grant" | "revoke", role?: string }} input
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function setRole({ databaseUrl, email, action, role = "VERIFICATION_REVIEWER" }) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run in production. Staff roles are granted by a reviewed change.");
  }
  const host = new URL(databaseUrl).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error(`Refusing to touch a non-local database (${host}).`);
  }
  if (!ROLES.includes(role)) throw new Error(`Unknown role. Known: ${ROLES.join(", ")}.`);

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const user = await client.query(`SELECT "id" FROM "users" WHERE "email" = $1`, [
      email.trim().toLowerCase(),
    ]);
    if (user.rowCount === 0) return { ok: false, message: "No account with that email." };
    const userId = user.rows[0].id;
    if (action === "grant") {
      await client.query(
        `INSERT INTO "user_roles" ("user_id", "role") VALUES ($1, $2::"UserRole")
         ON CONFLICT DO NOTHING`,
        [userId, role],
      );
      return { ok: true, message: `Granted ${role}.` };
    }
    await client.query(
      `DELETE FROM "user_roles" WHERE "user_id" = $1 AND "role" = $2::"UserRole"`,
      [userId, role],
    );
    return { ok: true, message: `Removed ${role}.` };
  } finally {
    await client.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [email, action, role] = process.argv.slice(2);
  if (!email || (action !== "grant" && action !== "revoke")) {
    console.error("Usage: node scripts/dev-grant-role.mjs <email> grant|revoke [ROLE]");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set (see .env.example).");
    process.exit(1);
  }
  const result = await setRole({ databaseUrl: process.env.DATABASE_URL, email, action, role });
  console.log(result.message);
  process.exit(result.ok ? 0 : 1);
}
