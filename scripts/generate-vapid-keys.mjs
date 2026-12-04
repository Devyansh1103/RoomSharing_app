#!/usr/bin/env node
/**
 * Generates a VAPID key pair for Web Push (RFC 8292): a P-256 key pair, base64url-encoded the way
 * browsers and push services expect (uncompressed 65-byte public key, 32-byte private scalar).
 *
 * Prints the three variables to stdout and writes nothing to disk. Paste them into `.env` (or your
 * host's secret store) yourself. The private key is a secret: never commit it, log it or send it to
 * the browser. Changing the keys later means every browser has to turn notifications on again.
 *
 *   node scripts/generate-vapid-keys.mjs [mailto:you@example.com | https://your.site]
 */
import { createECDH } from "node:crypto";

const subject = process.argv[2] ?? "mailto:replace-me@example.com";
if (!/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(subject)) {
  console.error("The subject must be a mailto: address or an https:// URL.");
  process.exit(1);
}

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
// getPrivateKey() can return fewer than 32 bytes when the scalar has leading zeros.
const privateKey = Buffer.alloc(32);
const raw = ecdh.getPrivateKey();
raw.copy(privateKey, 32 - raw.length);

console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString("base64url")}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey.toString("base64url")}`);
console.log(`VAPID_SUBJECT=${subject}`);
