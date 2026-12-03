import type { NextRequest } from "next/server";
import { DISCOVERY_PAGE } from "@/lib/discovery/catalog";
import { requireApiUser } from "@/server/auth/guard";
import { badCursor } from "@/server/discovery/http";
import { listSavedListings } from "@/server/discovery/listings";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";

/**
 * GET /api/saved-listings?cursor= — the signed-in user's saved listings, newest first. Only
 * ever the session user's own list; there is no way to ask for someone else's.
 */
export const GET = apiRoute("saved.list", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const cursor = request.nextUrl.searchParams.get("cursor") || null;
  if (cursor && cursor.length > DISCOVERY_PAGE.cursorMax) return badCursor();
  const result = await listSavedListings(auth.user.id, {
    cursor,
    limit: DISCOVERY_PAGE.defaultSize,
  });
  if (!result.ok) return badCursor();
  return auth.finalize(jsonOk(result.page));
});
