import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { brand } from "@/config/brand";
import { NOTIFICATION_CATALOG } from "@/lib/notifications/catalog";
import type { NotificationType } from "@/lib/notifications/types";
import { getServerEnv } from "@/server/env";

/**
 * Email channel (Phase 11). There is no email provider in the project yet, so this is the seam a
 * provider plugs into, plus a development transport that never sends anything:
 *
 * - EMAIL_TRANSPORT=none (default): no transport. Email can't be turned on, and any queued email
 *   is skipped with "email-not-configured".
 * - EMAIL_TRANSPORT=dev: writes each email as a JSON file in DEV_MAIL_DIR (git-ignored .data/),
 *   named by delivery id, so a retry overwrites instead of duplicating. Refused in production.
 *
 * A real provider (an HTTP API or SMTP) becomes a third value here and a third transport below;
 * credentials go in environment variables, never in code.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Stable per delivery: providers that support idempotency keys get it, the dev transport uses it as the file name. */
  idempotencyKey: string;
}

export type EmailSendResult =
  { ok: true; providerMessageId: string } | { ok: false; retry: boolean; code: string };

export interface EmailTransport {
  name: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
}

const DEFAULT_FROM = `${brand.name} <notifications@localhost>`;

function devTransport(dir: string, from: string): EmailTransport {
  return {
    name: "dev",
    async send(message) {
      try {
        await mkdir(dir, { recursive: true });
        const file = path.join(dir, `${message.idempotencyKey}.json`);
        const record = { from, ...message, writtenAt: new Date().toISOString() };
        await writeFile(file, JSON.stringify(record, null, 2), "utf8");
        return { ok: true, providerMessageId: `dev:${message.idempotencyKey}` };
      } catch {
        return { ok: false, retry: true, code: "dev-mail-write-failed" };
      }
    },
  };
}

let override: EmailTransport | null | undefined;

/** The configured transport, or null when email isn't set up on this server. */
export function getEmailTransport(): EmailTransport | null {
  if (override !== undefined) return override;
  const env = getServerEnv();
  if (env.EMAIL_TRANSPORT === "dev") {
    return devTransport(path.resolve(env.DEV_MAIL_DIR), env.EMAIL_FROM ?? DEFAULT_FROM);
  }
  return null;
}

export const isEmailAvailable = () => getEmailTransport() !== null;

/** Tests only: use this transport (null = none) instead of the configured one. */
export function setEmailTransportForTests(transport: EmailTransport | null | undefined) {
  override = transport;
}

/**
 * The email for one notification. Generic on purpose (PRD §8.10): no names, listing titles,
 * message text or account details — just what kind of thing happened and a link back. The link
 * opens the notification in the app, which requires signing in and checks it is theirs.
 */
export function composeEmail(
  type: NotificationType,
  notificationId: string,
  origin: string,
): { subject: string; text: string } {
  const { title, body } = NOTIFICATION_CATALOG[type].generic;
  const text = [
    "Hi,",
    "",
    `${title}.`,
    body,
    "",
    `Open it in ${brand.name}: ${origin}/notifications/${notificationId}`,
    "",
    "—",
    `You're getting this because email notifications are on for your ${brand.name} account.`,
    `Change what we email you about: ${origin}/settings#notifications`,
  ].join("\n");
  return { subject: title, text };
}
