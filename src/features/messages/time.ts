import { formatDate, formatTime } from "@/lib/format";
import { todayInMarket } from "@/lib/housing/values";

/** The calendar day (YYYY-MM-DD) a timestamp falls on in the market's time zone. */
export const marketDay = (iso: string) => todayInMarket(new Date(iso));

/** "14:05" for today, "3 Dec" before that — for the conversation list. */
export function listTimestamp(iso: string, now = new Date()): string {
  return marketDay(iso) === todayInMarket(now) ? formatTime(iso) : formatDate(marketDay(iso));
}

/** "Today", or "3 Dec", for the day separators in a conversation. */
export function dayLabel(iso: string, now = new Date()): string {
  return marketDay(iso) === todayInMarket(now) ? "Today" : formatDate(marketDay(iso));
}
