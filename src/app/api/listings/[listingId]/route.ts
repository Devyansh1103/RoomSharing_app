import type { NextRequest } from "next/server";
import { updateListingSchema } from "@/lib/listings/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import {
  listingErrorResponse,
  listingNotFound,
  listingValidationError,
} from "@/server/listings/http";
import { deleteListing, getListingForViewer, updateListing } from "@/server/listings/service";

type Ctx = RouteContext<"/api/listings/[listingId]">;

/**
 * GET /api/listings/:listingId — `{ view: "owner", listing }` for the owner (everything,
 * including private status details); `{ view: "public", listing }` for other signed-in members,
 * only while the listing is ACTIVE. Everything else is 404, as if it didn't exist.
 */
export const GET = apiRoute("listing.get", async (request: NextRequest, ctx: Ctx) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const { listingId } = await ctx.params;
  const result = await getListingForViewer(auth.user.id, listingId);
  if (!result) return listingNotFound();
  return auth.finalize(jsonOk(result));
});

/**
 * PATCH /api/listings/:listingId — partial, versioned update by the owner.
 * Body: { version, details: { ...changed fields }, acknowledgeReview? }.
 */
export const PATCH = apiRoute("listing.update", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request, 32 * 1024);
  if (!body.ok) return body.response;
  const parsed = updateListingSchema.safeParse(body.body);
  if (!parsed.success) return listingValidationError(parsed.error);

  const { listingId } = await ctx.params;
  const result = await updateListing(auth.user.id, listingId, parsed.data);
  if (!result.ok) return listingErrorResponse(result.error);
  return auth.finalize(jsonOk({ listing: result.listing }));
});

/** DELETE /api/listings/:listingId — only drafts that were never submitted (otherwise archive). */
export const DELETE = apiRoute("listing.delete", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const { listingId } = await ctx.params;
  const result = await deleteListing(auth.user.id, listingId);
  if (!result.ok) return listingErrorResponse(result.error);
  return auth.finalize(jsonOk({ deleted: true }));
});
