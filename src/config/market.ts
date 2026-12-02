/**
 * Target market (PRD §16: "Initial market assumed to be India; currency INR").
 * Currency, locale and time zone come from here instead of being hard-coded in features.
 * Supporting another market means adding it here, plus its region list in
 * src/lib/housing/catalog.ts and the matching DB CHECK constraints.
 */
export const market = {
  countryCode: "IN",
  countryName: "India",
  currency: "INR",
  currencySymbol: "₹",
  locale: "en-IN",
  timeZone: "Asia/Kolkata",
} as const;

export const SUPPORTED_COUNTRIES = [market.countryCode] as const;
export const SUPPORTED_CURRENCIES = [market.currency] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];
