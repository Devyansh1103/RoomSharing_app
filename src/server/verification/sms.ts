import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getServerEnv } from "@/server/env";

/**
 * SMS channel for phone verification codes (Phase 12, D147). There is no approved SMS provider
 * yet (KB: "Auth/OTP vendor — Open"), so this is the seam one plugs into, plus a development
 * transport that sends nothing:
 *
 * - SMS_TRANSPORT=none (default): phone verification is unavailable.
 * - SMS_TRANSPORT=dev: writes each message as a JSON file in DEV_SMS_DIR (git-ignored .data/) so a
 *   developer can read the code. Refused in production by env validation, and refused here too.
 *
 * A real provider becomes another value and transport here, with its credentials in environment
 * variables. In India, sending OTP SMS also needs DLT registration of the sender and template.
 */

export interface SmsMessage {
  to: string;
  text: string;
  idempotencyKey: string;
}

export type SmsSendResult = { ok: true } | { ok: false; code: string };

export interface SmsTransport {
  name: string;
  send(message: SmsMessage): Promise<SmsSendResult>;
}

function devTransport(dir: string): SmsTransport {
  return {
    name: "dev",
    async send(message) {
      if (process.env.NODE_ENV === "production") return { ok: false, code: "dev-sms-refused" };
      try {
        await mkdir(dir, { recursive: true });
        const record = { ...message, writtenAt: new Date().toISOString() };
        await writeFile(
          path.join(dir, `${message.idempotencyKey}.json`),
          JSON.stringify(record, null, 2),
          "utf8",
        );
        return { ok: true };
      } catch {
        return { ok: false, code: "dev-sms-write-failed" };
      }
    },
  };
}

let override: SmsTransport | null | undefined;

export function getSmsTransport(): SmsTransport | null {
  if (override !== undefined) return override;
  const env = getServerEnv();
  if (env.SMS_TRANSPORT === "dev" && env.NODE_ENV !== "production") {
    return devTransport(path.resolve(env.DEV_SMS_DIR));
  }
  return null;
}

export const isSmsAvailable = () => getSmsTransport() !== null;

/** Tests only (refused in production). null = no transport. */
export function setSmsTransportForTests(transport: SmsTransport | null | undefined) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Test SMS transports are not allowed in production.");
  }
  override = transport;
}
