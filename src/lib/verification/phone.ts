/**
 * Phone numbers for verification (Phase 12). The market is India (src/config/market.ts), so only
 * Indian mobile numbers are accepted: 10 digits starting 6–9, stored in E.164 ("+919876543210").
 * Accepts the usual ways people type them: spaces, dashes, brackets, a leading 0, 91 or +91.
 */

const E164_IN = /^\+91[6-9]\d{9}$/;

export function normalizeIndianMobile(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 32) return null;
  const trimmed = input.trim();
  // Digits and the usual separators, with an optional "+" (or "(+") at the start only.
  if (!/^\(?\+?[\d\s\-().]+$/.test(trimmed)) return null;
  const plus = /^\(?\+/.test(trimmed);
  let digits = trimmed.replace(/\D/g, "");
  if (plus) {
    if (!digits.startsWith("91")) return null;
    digits = digits.slice(2);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  const e164 = `+91${digits}`;
  return E164_IN.test(e164) ? e164 : null;
}

export const isE164IndianMobile = (value: string) => E164_IN.test(value);

/** "+91 ••••••3210": enough for the owner to recognise it, nothing more. */
export function maskPhone(e164: string): string {
  return `+91 ••••••${e164.slice(-4)}`;
}
