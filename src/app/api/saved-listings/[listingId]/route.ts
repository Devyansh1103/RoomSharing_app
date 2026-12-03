import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { limitSavedChanges, saveErrorResponse } from "@/server/discovery/http";
import { saveListing, unsaveListing } from "@/server/discovery/listings";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";

type Ctx = RouteContext<"/api/saved-listings/[listingId]">;

/**
 * POST /api/saved-listings/:listingId — save an active listing (idempotent). A bookmark only:
 * it is not a roommate like, not a match and not an inquiry.
 */
export const POST = apiRoute("saved.add", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitSavedChanges(auth);
  if (limited) return limited;
  const { listingId } = await ctx.params;
  const result = await saveListing(auth.user.id, listingId);
  if (!result.ok) return saveErrorResponse(result.error);
  return auth.finalize(jsonOk({ listingId, saved: true, changed: result.changed }));
});

/** DELETE /api/saved-listings/:listingId — remove from saved (idempotent; any listing state). */
export const DELETE = apiRoute("saved.remove", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitSavedChanges(auth);
  if (limited) return limited;
  const { listingId } = await ctx.params;
  const result = await unsaveListing(auth.user.id, listingId);
  if (!result.ok) return saveErrorResponse(result.error);
  return auth.finalize(jsonOk({ listingId, saved: false, changed: result.changed }));
});
