import { market } from "@/config/market";
import type { BudgetRange, Money, RentBasis } from "@/types/domain";

/*
 * Formatting helpers. Time zones are fixed so server and client render identical strings
 * (avoids hydration mismatches). Currency and locale come from src/config/market.ts
 * (PRD §16: India, INR); each Money value carries its own currency code.
 */

const moneyFormats = new Map<string, Intl.NumberFormat>();
function moneyFormat(currency: string): Intl.NumberFormat {
  let format = moneyFormats.get(currency);
  if (!format) {
    format = new Intl.NumberFormat(market.locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    });
    moneyFormats.set(currency, format);
  }
  return format;
}

/** Money is stored in minor units (paise), as recommended by TRD §6. */
export function formatMoney(money: Money | { amountMinor: number; currency: string }): string {
  return moneyFormat(money.currency).format(money.amountMinor / 100);
}

export function formatBudgetRange(budget: BudgetRange): string {
  return `${formatMoney(budget.min)}–${formatMoney(budget.max)}`;
}

export const rentBasisLabel: Record<RentBasis, string> = {
  per_person: "per person / month",
  total: "total / month",
};

const shortDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const longDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const time = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
const dayAndTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

/** `isoDate` is a calendar date (YYYY-MM-DD). */
export function formatDate(isoDate: string, withYear = false): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return (withYear ? longDate : shortDate).format(date);
}

/** `isoDateTime` is a UTC timestamp. Rendered in IST for the assumed India market. */
export function formatTime(isoDateTime: string): string {
  return time.format(new Date(isoDateTime));
}

export function formatDayAndTime(isoDateTime: string): string {
  return dayAndTime.format(new Date(isoDateTime));
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
