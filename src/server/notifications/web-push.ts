import "server-only";
import {
  createECDH,
  createPrivateKey,
  createCipheriv,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";

/**
 * Web Push sending (Phase 11), standard protocol only — no third-party service or library:
 * - payload encryption: RFC 8291 (Message Encryption for Web Push) with the "aes128gcm" content
 *   coding of RFC 8188, one record;
 * - sender authentication: VAPID, RFC 8292 (an ES256-signed JWT for the push service's origin).
 *
 * Everything comes from node:crypto. The private VAPID key stays on the server. Requests go only to
 * endpoints that passed `isAllowedPushEndpoint` when they were registered, never follow
 * redirects, and time out.
 */

export interface VapidConfig {
  /** base64url, uncompressed P-256 public key (65 bytes). */
  publicKey: string;
  /** base64url, P-256 private scalar (32 bytes). */
  privateKey: string;
  /** mailto: or https: contact for the push service operator. */
  subject: string;
}

export interface PushTarget {
  endpoint: string;
  /** base64url browser public key (65 bytes). */
  p256dh: string;
  /** base64url browser auth secret (16 bytes). */
  auth: string;
}

const b64url = (value: string) => Buffer.from(value, "base64url");
const toB64url = (value: Buffer) => value.toString("base64url");

/** Record size advertised in the header; the payload must fit one record. */
const RECORD_SIZE = 4096;
/** Room for the 1-byte delimiter and the 16-byte tag. */
export const MAX_PAYLOAD_BYTES = RECORD_SIZE - 17;

/**
 * RFC 8291 §3.4 / RFC 8188 §2: encrypts `payload` for one browser. `options` fixes the sender's
 * ephemeral key and salt — for the RFC test vector only; normal sends get fresh random ones.
 */
export function encryptPayload(
  payload: Buffer,
  target: Pick<PushTarget, "p256dh" | "auth">,
  options: { ephemeralPrivateKey?: Buffer; salt?: Buffer } = {},
): Buffer {
  if (payload.length > MAX_PAYLOAD_BYTES) throw new Error("push payload too large");
  const uaPublic = b64url(target.p256dh);
  const authSecret = b64url(target.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) throw new Error("invalid p256dh key");
  if (authSecret.length !== 16) throw new Error("invalid auth secret");

  const ecdh = createECDH("prime256v1");
  if (options.ephemeralPrivateKey) ecdh.setPrivateKey(options.ephemeralPrivateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const salt = options.salt ?? randomBytes(16);

  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" || 0x00 || ua_public || as_public, 32)
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16),
  );
  const nonce = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12),
  );

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  // Single (last) record: plaintext followed by the 0x02 delimiter, no extra padding.
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([0x02])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ciphertext]);
}

/** RFC 8292 §2–3: `Authorization: vapid t=<jwt>, k=<public key>` for this endpoint's origin. */
export function vapidAuthorization(endpoint: string, vapid: VapidConfig, now = Date.now()): string {
  const audience = new URL(endpoint).origin;
  const header = toB64url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = toB64url(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        // At most 24 hours ahead (RFC 8292 §2); 12 is the usual choice.
        exp: Math.floor(now / 1000) + 12 * 60 * 60,
        sub: vapid.subject,
      }),
    ),
  );
  const signingInput = `${header}.${claims}`;
  const signature = sign("sha256", Buffer.from(signingInput), {
    key: vapidPrivateKey(vapid),
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${signingInput}.${toB64url(signature)}, k=${vapid.publicKey}`;
}

function vapidPrivateKey(vapid: VapidConfig) {
  const pub = b64url(vapid.publicKey);
  if (pub.length !== 65 || pub[0] !== 0x04) throw new Error("invalid VAPID public key");
  return createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      d: vapid.privateKey,
      x: toB64url(pub.subarray(1, 33)),
      y: toB64url(pub.subarray(33, 65)),
    },
  });
}

/** Push service result, classified so the caller knows whether to retry or forget the browser. */
export type PushSendResult =
  | { ok: true; status: number }
  | {
      ok: false;
      /** The subscription is gone for good (expired or unsubscribed): delete it. */
      gone: boolean;
      /** Worth trying again later (rate limit, outage, network). */
      retry: boolean;
      code: string;
    };

export interface PushSendOptions {
  /** Seconds the push service may hold it while the device is offline. */
  ttlSeconds: number;
  /** Replaces an undelivered push with the same topic (≤ 32 base64url characters). */
  topic?: string;
  urgency?: "very-low" | "low" | "normal" | "high";
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function sendPush(
  target: PushTarget,
  payload: unknown,
  vapid: VapidConfig,
  options: PushSendOptions,
): Promise<PushSendResult> {
  let body: Buffer;
  try {
    body = encryptPayload(Buffer.from(JSON.stringify(payload)), target);
  } catch {
    // Keys the browser gave us are unusable: this subscription can never work.
    return { ok: false, gone: true, retry: false, code: "invalid-subscription" };
  }
  const headers: Record<string, string> = {
    Authorization: vapidAuthorization(target.endpoint, vapid),
    "Content-Encoding": "aes128gcm",
    "Content-Type": "application/octet-stream",
    TTL: String(options.ttlSeconds),
    Urgency: options.urgency ?? "normal",
  };
  if (options.topic) headers.Topic = options.topic;

  let response: Response;
  try {
    response = await (options.fetchImpl ?? fetch)(target.endpoint, {
      method: "POST",
      headers,
      body: new Uint8Array(body),
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  } catch {
    return { ok: false, gone: false, retry: true, code: "network-error" };
  }
  const status = response.status;
  // Don't keep the connection busy reading a body we never use.
  void response.body?.cancel().catch(() => {});
  if (status >= 200 && status < 300) return { ok: true, status };
  if (status === 404 || status === 410) {
    return { ok: false, gone: true, retry: false, code: "subscription-gone" };
  }
  if (status === 429 || status >= 500) {
    return { ok: false, gone: false, retry: true, code: `push-service-${status}` };
  }
  // 400, 401, 403, 413…: our request or the subscription is wrong; retrying won't help.
  return { ok: false, gone: false, retry: false, code: `push-service-${status}` };
}
