import {
  DISCOVERY_PAGE,
  LISTING_FILTERS,
  LISTING_SORTS,
  MONEY_FILTER_MAX,
  RANGE_PAIRS,
  ROOMMATE_FILTERS,
  ROOMMATE_SORTS,
  type FilterDef,
  type FilterOption,
  type ListingSort,
  type RoommateSort,
} from "./catalog";

/**
 * Parsing and writing discovery query strings. Pure functions, used by the API routes, the
 * server-rendered pages (same rules, same errors) and the client (URL ⇄ filter state).
 */

/** text/choice/date → string, multi → string[], money/count → number (whole units). */
export type FilterValue = string | string[] | number;
export type FilterValues = Record<string, FilterValue>;

export type DiscoveryMode = "roommates" | "listings";

export interface DiscoveryQuery<S extends string> {
  filters: FilterValues;
  sort: S;
  cursor: string | null;
  limit: number;
}

export type ParseResult<S extends string> =
  { ok: true; query: DiscoveryQuery<S> } | { ok: false; fieldErrors: Record<string, string> };

/** Anything URLSearchParams-like, or Next's `searchParams` object. */
export type QueryInput = URLSearchParams | Record<string, string | string[] | undefined>;

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LIST = 25;

function read(input: QueryInput, key: string): string | undefined {
  if (input instanceof URLSearchParams) return input.get(key) ?? undefined;
  const value = input[key];
  return Array.isArray(value) ? value[0] : value;
}

function isRealDate(value: string) {
  if (!DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Collapses whitespace; returns null for an empty value. */
const cleanText = (raw: string) => raw.trim().replace(/\s+/g, " ") || null;

function parseOne(def: FilterDef, raw: string): { value: FilterValue } | { error: string } | null {
  switch (def.kind) {
    case "text": {
      const text = cleanText(raw);
      if (text === null) return null;
      if (text.length > def.max) return { error: `Use at most ${def.max} characters.` };
      return { value: text };
    }
    case "choice":
      if (!raw) return null;
      return def.options.some((o) => o.value === raw)
        ? { value: raw }
        : { error: "Choose one of the listed options." };
    case "multi": {
      const values = [
        ...new Set(
          raw
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean),
        ),
      ];
      if (values.length === 0) return null;
      if (values.length > MAX_LIST) return { error: `Choose at most ${MAX_LIST}.` };
      // Interests come from the database catalog; elsewhere the options are fixed.
      const known =
        def.options.length === 0
          ? values.every((v) => SLUG.test(v))
          : values.every((v) => def.options.some((o) => o.value === v));
      return known ? { value: values } : { error: "Choose from the listed options." };
    }
    case "money": {
      if (!raw) return null;
      if (!/^\d{1,9}$/.test(raw)) return { error: "Enter a whole amount." };
      const amount = Number(raw);
      if (amount > MONEY_FILTER_MAX) return { error: "That amount is too large." };
      return { value: amount };
    }
    case "count": {
      if (!raw) return null;
      const n = Number(raw);
      return /^\d{1,3}$/.test(raw) && n >= def.min && n <= def.max
        ? { value: n }
        : { error: `Enter a number from ${def.min} to ${def.max}.` };
    }
    case "date":
      if (!raw) return null;
      return isRealDate(raw) ? { value: raw } : { error: "Enter a valid date." };
  }
}

export const filtersFor = (mode: DiscoveryMode) =>
  mode === "roommates" ? ROOMMATE_FILTERS : LISTING_FILTERS;
const sortsFor = (mode: DiscoveryMode) => (mode === "roommates" ? ROOMMATE_SORTS : LISTING_SORTS);

/** Reads filters only (no sort or paging); used by both parsers and by the client. */
export function parseFilters(
  defs: FilterDef[],
  input: QueryInput,
): { values: FilterValues; fieldErrors: Record<string, string> } {
  const values: FilterValues = {};
  const fieldErrors: Record<string, string> = {};
  for (const def of defs) {
    const raw = read(input, def.key);
    if (raw === undefined) continue;
    const parsed = parseOne(def, raw);
    if (!parsed) continue;
    if ("error" in parsed) fieldErrors[def.key] = parsed.error;
    else values[def.key] = parsed.value;
  }
  for (const [low, high] of RANGE_PAIRS) {
    const a = values[low];
    const b = values[high];
    if (typeof a === "number" && typeof b === "number" && a > b) {
      fieldErrors[high] = "The upper amount must be at least the lower amount.";
    }
  }
  return { values, fieldErrors };
}

export function parseDiscoveryQuery(
  mode: "roommates",
  input: QueryInput,
): ParseResult<RoommateSort>;
export function parseDiscoveryQuery(mode: "listings", input: QueryInput): ParseResult<ListingSort>;
export function parseDiscoveryQuery(mode: DiscoveryMode, input: QueryInput): ParseResult<string> {
  const { values, fieldErrors } = parseFilters(filtersFor(mode), input);
  const sorts = sortsFor(mode);
  const rawSort = read(input, "sort");
  let sort: string = sorts[0].value;
  if (rawSort) {
    if (sorts.some((s) => s.value === rawSort)) sort = rawSort;
    else fieldErrors.sort = "Unknown sort order.";
  }
  const cursor = read(input, "cursor") || null;
  if (cursor && cursor.length > DISCOVERY_PAGE.cursorMax) fieldErrors.cursor = "Invalid cursor.";
  const rawLimit = read(input, "limit");
  let limit: number = DISCOVERY_PAGE.defaultSize;
  if (rawLimit) {
    const n = Number(rawLimit);
    if (/^\d{1,3}$/.test(rawLimit) && n >= 1 && n <= DISCOVERY_PAGE.maxSize) limit = n;
    else fieldErrors.limit = `Use a page size from 1 to ${DISCOVERY_PAGE.maxSize}.`;
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, query: { filters: values, sort, cursor, limit } };
}

/** Filter values (+ sort) → query string in a stable order. Empty values are left out. */
export function toSearchParams(
  defs: FilterDef[],
  values: FilterValues,
  extra: Record<string, string | null | undefined> = {},
): URLSearchParams {
  const params = new URLSearchParams();
  for (const def of defs) {
    const value = values[def.key];
    if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
      continue;
    }
    params.set(def.key, Array.isArray(value) ? value.join(",") : String(value));
  }
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
  return params;
}

export interface FilterChip {
  key: string;
  /** For multi-value filters: the single value this chip removes. */
  value?: string;
  label: string;
}

const optionLabel = (options: FilterOption[], value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

/**
 * Human-readable chips for the active filters. `formatMoney` formats whole units;
 * `dynamicOptions` supplies labels for catalogs loaded at runtime (interests).
 */
export function filterChips(
  defs: FilterDef[],
  values: FilterValues,
  formatMoney: (wholeUnits: number) => string,
  formatDate: (iso: string) => string,
  dynamicOptions: Record<string, FilterOption[]> = {},
): FilterChip[] {
  const chips: FilterChip[] = [];
  for (const def of defs) {
    const value = values[def.key];
    if (value === undefined) continue;
    switch (def.kind) {
      case "multi": {
        const options = def.options.length > 0 ? def.options : (dynamicOptions[def.key] ?? []);
        for (const v of value as string[]) {
          chips.push({ key: def.key, value: v, label: `${def.label}: ${optionLabel(options, v)}` });
        }
        break;
      }
      case "choice":
        chips.push({ key: def.key, label: optionLabel(def.options, value as string) });
        break;
      case "money":
        chips.push({ key: def.key, label: `${def.label} ${formatMoney(value as number)}` });
        break;
      case "date":
        chips.push({ key: def.key, label: `${def.label} ${formatDate(value as string)}` });
        break;
      default:
        chips.push({ key: def.key, label: `${def.label}: ${value}` });
    }
  }
  return chips;
}

/** Removes one chip's worth of filter (a whole filter, or one value of a list). */
export function withoutChip(values: FilterValues, chip: FilterChip): FilterValues {
  const next = { ...values };
  const current = next[chip.key];
  if (chip.value !== undefined && Array.isArray(current)) {
    const kept = current.filter((v) => v !== chip.value);
    if (kept.length > 0) next[chip.key] = kept;
    else delete next[chip.key];
  } else {
    delete next[chip.key];
  }
  return next;
}
