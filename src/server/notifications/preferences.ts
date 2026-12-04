import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { DEFAULT_PREFERENCES } from "@/lib/notifications/catalog";
import type { NotificationPreferencesView } from "@/lib/notifications/types";
import type { PreferencesPatch } from "@/lib/notifications/validation";
import { getDb } from "@/server/db";
import { log } from "@/server/logger";
import { isEmailAvailable } from "./email";

type Db = Prisma.TransactionClient | ReturnType<typeof getDb>;

const select = {
  userId: true,
  matches: true,
  messages: true,
  inquiries: true,
  listings: true,
  emailEnabled: true,
} satisfies Prisma.NotificationPreferencesSelect;

type Row = Prisma.NotificationPreferencesGetPayload<{ select: typeof select }>;

const toView = (row: Row | null | undefined): NotificationPreferencesView =>
  row
    ? {
        matches: row.matches,
        messages: row.messages,
        inquiries: row.inquiries,
        listings: row.listings,
        email: row.emailEnabled,
      }
    : { ...DEFAULT_PREFERENCES };

export async function getPreferences(userId: string, db: Db = getDb()) {
  return toView(await db.notificationPreferences.findUnique({ where: { userId }, select }));
}

/** Preferences for several people at once (defaults for anyone without a row). */
export async function preferencesFor(
  db: Db,
  userIds: string[],
): Promise<Map<string, NotificationPreferencesView>> {
  const unique = [...new Set(userIds)];
  const rows =
    unique.length === 0
      ? []
      : await db.notificationPreferences.findMany({ where: { userId: { in: unique } }, select });
  const byUser = new Map(rows.map((row) => [row.userId, row]));
  return new Map(unique.map((id) => [id, toView(byUser.get(id))]));
}

export type UpdatePreferencesResult =
  | { ok: true; preferences: NotificationPreferencesView }
  | { ok: false; code: "email-unavailable" | "email-not-verified" };

/**
 * Changes only the switches sent. Email can't be turned on while no email provider is configured
 * (it could never be delivered), nor before the address is confirmed (Phase 12: we only email
 * addresses shown to belong to the person); turning it off always works. Turning a topic off affects new
 * notifications; copies already queued are skipped when the worker sees the setting.
 */
export async function updatePreferences(
  userId: string,
  patch: PreferencesPatch,
): Promise<UpdatePreferencesResult> {
  if (patch.email === true) {
    if (!isEmailAvailable()) return { ok: false, code: "email-unavailable" };
    const user = await getDb().user.findUnique({
      where: { id: userId },
      select: { emailVerifiedAt: true },
    });
    if (!user?.emailVerifiedAt) return { ok: false, code: "email-not-verified" };
  }
  const data = {
    ...(patch.matches !== undefined && { matches: patch.matches }),
    ...(patch.messages !== undefined && { messages: patch.messages }),
    ...(patch.inquiries !== undefined && { inquiries: patch.inquiries }),
    ...(patch.listings !== undefined && { listings: patch.listings }),
    ...(patch.email !== undefined && { emailEnabled: patch.email }),
  };
  const row = await getDb().notificationPreferences.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
    select,
  });
  log.info("notifications.preferences_updated", { fields: Object.keys(data).join(",") });
  return { ok: true, preferences: toView(row) };
}
