// DEVELOPMENT ONLY — stands in for the moderation tool (Admin phase) so listings can be taken
// through review locally and in end-to-end tests. It is not an admin workflow and is never
// deployed: it refuses to run with NODE_ENV=production or against a non-local database.
//
//   node scripts/dev-moderate-listing.mjs <listingId> approve
//   node scripts/dev-moderate-listing.mjs <listingId> reject "Reason the owner will see"
//
// It applies the same guarded transitions as src/server/listings/moderation.ts
// (approve: PENDING_REVIEW → ACTIVE; reject: PENDING_REVIEW | ACTIVE | PAUSED → REJECTED),
// in one transaction, records the change in listing_status_changes, and (Phase 11) notifies the
// owner.
import "dotenv/config";
import { pathToFileURL } from "node:url";
import pg from "pg";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @param {{ databaseUrl: string, listingId: string, decision: "approve" | "reject", reason?: string }} input
 * @returns {Promise<{ ok: boolean, status?: string, message?: string }>}
 */
export async function moderateListing({ databaseUrl, listingId, decision, reason }) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run in production. Moderation belongs to the Admin phase.");
  }
  const host = new URL(databaseUrl).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error(`Refusing to touch a non-local database (${host}).`);
  }
  if (!UUID.test(listingId)) throw new Error("listingId must be a UUID.");
  if (decision === "reject" && !reason?.trim()) throw new Error("A rejection needs a reason.");

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT "status" FROM "listings" WHERE "id" = $1 FOR UPDATE`,
      [listingId],
    );
    if (current.rowCount === 0) {
      await client.query("ROLLBACK");
      return { ok: false, message: "No such listing." };
    }
    const from = current.rows[0].status;
    const allowed =
      decision === "approve" ? ["PENDING_REVIEW"] : ["PENDING_REVIEW", "ACTIVE", "PAUSED"];
    if (!allowed.includes(from)) {
      await client.query("ROLLBACK");
      return { ok: false, status: from, message: `Can't ${decision} a listing that is ${from}.` };
    }
    const to = decision === "approve" ? "ACTIVE" : "REJECTED";
    if (decision === "approve") {
      await client.query(
        `UPDATE "listings" SET "status" = 'ACTIVE', "status_changed_at" = now(),
           "published_at" = COALESCE("published_at", now()), "availability_confirmed_at" = now(),
           "rejection_reason" = NULL, "version" = "version" + 1, "updated_at" = now()
         WHERE "id" = $1`,
        [listingId],
      );
      await client.query(
        `UPDATE "listing_photos" SET "moderation_status" = 'APPROVED'
         WHERE "listing_id" = $1 AND "moderation_status" = 'PENDING'`,
        [listingId],
      );
    } else {
      await client.query(
        `UPDATE "listings" SET "status" = 'REJECTED', "status_changed_at" = now(), "rejected_at" = now(),
           "rejection_reason" = $2, "paused_at" = NULL, "version" = "version" + 1, "updated_at" = now()
         WHERE "id" = $1`,
        [listingId, reason.trim().slice(0, 500)],
      );
    }
    const change = await client.query(
      `INSERT INTO "listing_status_changes" ("id", "listing_id", "from_status", "to_status", "actor", "reason")
       VALUES (gen_random_uuid(), $1, $2, $3, 'MODERATOR', $4) RETURNING "id"`,
      [listingId, from, to, decision === "reject" ? reason.trim().slice(0, 500) : null],
    );
    // Phase 11: the owner's notification and its email/push copies, as
    // src/server/notifications/service.ts writes them (topic setting respected, one per change).
    // This process can't reach the app's open tabs; they pick it up on their next refresh, and the
    // app's delivery worker sends the copies.
    await client.query(
      `WITH n AS (
         INSERT INTO "notifications" ("id", "user_id", "type", "listing_id", "dedupe_key", "created_at", "event_at")
         SELECT gen_random_uuid(), l."owner_user_id", $2::"NotificationType", l."id", 'listing-status:' || $3, now(), now()
         FROM "listings" l LEFT JOIN "notification_preferences" p ON p."user_id" = l."owner_user_id"
         WHERE l."id" = $1 AND COALESCE(p."listings", true)
         ON CONFLICT ("user_id", "dedupe_key") DO NOTHING
         RETURNING "id", "user_id"
       )
       INSERT INTO "notification_deliveries" ("id", "notification_id", "channel", "next_attempt_at", "updated_at")
       SELECT gen_random_uuid(), n."id", 'EMAIL'::"NotificationChannel", now(), now()
       FROM n JOIN "notification_preferences" p ON p."user_id" = n."user_id" WHERE p."email_enabled"
       UNION ALL
       SELECT gen_random_uuid(), n."id", 'PUSH'::"NotificationChannel", now(), now()
       FROM n WHERE EXISTS (SELECT 1 FROM "push_subscriptions" s WHERE s."user_id" = n."user_id")`,
      [listingId, to === "ACTIVE" ? "LISTING_APPROVED" : "LISTING_REJECTED", change.rows[0].id],
    );
    await client.query("COMMIT");
    return { ok: true, status: to };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [listingId, decision, reason] = process.argv.slice(2);
  if (!listingId || (decision !== "approve" && decision !== "reject")) {
    console.error(
      'Usage: node scripts/dev-moderate-listing.mjs <listingId> approve|reject ["reason"]',
    );
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set (see .env.example).");
    process.exit(1);
  }
  const result = await moderateListing({
    databaseUrl: process.env.DATABASE_URL,
    listingId,
    decision,
    reason,
  });
  console.log(result.ok ? `Listing is now ${result.status}.` : result.message);
  process.exit(result.ok ? 0 : 1);
}
