import "server-only";

/**
 * Opaque keyset-pagination cursors: the sort they belong to, the last row's sort value and
 * its id (the tie-breaker). A cursor from another sort, or one that doesn't decode, is
 * rejected — the caller answers 400 rather than silently restarting the list.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Cursor {
  sort: string;
  /** An ISO timestamp or a number, depending on the sort. */
  value: string | number;
  id: string;
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify({ s: cursor.sort, v: cursor.value, i: cursor.id })).toString(
    "base64url",
  );
}

export function decodeCursor(
  raw: string,
  sort: string,
  valueKind: "date" | "number",
): Cursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    if (parsed.s !== sort || typeof parsed.i !== "string" || !UUID.test(parsed.i)) return null;
    if (valueKind === "number") {
      return Number.isSafeInteger(parsed.v)
        ? { sort, value: parsed.v as number, id: parsed.i }
        : null;
    }
    if (typeof parsed.v !== "string" || Number.isNaN(new Date(parsed.v).getTime())) return null;
    return { sort, value: parsed.v, id: parsed.i };
  } catch {
    return null;
  }
}

/**
 * The "after this row" condition for a two-column keyset (value, id) in the given direction.
 * Rows with the same value are ordered by id in the same direction, so pages never overlap.
 */
export function keysetAfter(
  field: string,
  cursor: Cursor,
  direction: "asc" | "desc",
  valueKind: "date" | "number",
) {
  const value = valueKind === "date" ? new Date(cursor.value as string) : cursor.value;
  const beyond = direction === "desc" ? "lt" : "gt";
  return {
    OR: [{ [field]: { [beyond]: value } }, { [field]: value, id: { [beyond]: cursor.id } }],
  };
}
