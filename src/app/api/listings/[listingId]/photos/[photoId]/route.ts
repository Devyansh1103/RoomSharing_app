import type { NextRequest } from "next/server";
import { photoUpdateSchema } from "@/lib/listings/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { listingErrorResponse, listingValidationError } from "@/server/listings/http";
import { removeListingPhoto, updateListingPhoto } from "@/server/listings/photos";

type Ctx = RouteContext<"/api/listings/[listingId]/photos/[photoId]">;

/** PATCH /api/listings/:listingId/photos/:photoId — change the category. Body: { category }. */
export const PATCH = apiRoute("listing.photo.update", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = photoUpdateSchema.safeParse(body.body);
  if (!parsed.success) return listingValidationError(parsed.error);
  const { listingId, photoId } = await ctx.params;
  const result = await updateListingPhoto(auth.user.id, listingId, photoId, parsed.data.category);
  if (!result.ok) return listingErrorResponse(result.error);
  return auth.finalize(jsonOk({ listing: result.listing }));
});

/** DELETE /api/listings/:listingId/photos/:photoId — remove a photo (and its stored bytes). */
export const DELETE = apiRoute("listing.photo.remove", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const { listingId, photoId } = await ctx.params;
  const result = await removeListingPhoto(auth.user.id, listingId, photoId);
  if (!result.ok) return listingErrorResponse(result.error);
  return auth.finalize(jsonOk({ listing: result.listing }));
});
