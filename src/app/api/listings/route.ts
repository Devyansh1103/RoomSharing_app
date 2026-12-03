import type { NextRequest } from "next/server";
import { createListingSchema } from "@/lib/listings/validation";
import { requireApiUser } from "@/server/auth/guard";
import { limiters } from "@/server/auth/rate-limit";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { errors, jsonOk } from "@/server/http/responses";
import { listingErrorResponse, listingValidationError } from "@/server/listings/http";
import { createListing } from "@/server/listings/service";

/**
 * POST /api/listings — create a listing as a DRAFT for the signed-in user.
 * Body: { details: { listingType, ...any other details } }. The owner is always the session
 * user; there is no owner or status field (unknown fields are rejected).
 */
export const POST = apiRoute("listing.create", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request, 32 * 1024);
  if (!body.ok) return body.response;
  const parsed = createListingSchema.safeParse(body.body);
  if (!parsed.success) return listingValidationError(parsed.error);

  const limit = limiters.listingCreatesPerUser.hit(auth.user.id);
  if (!limit.allowed) {
    return errors.rateLimited(
      limit.retryAfterSeconds,
      "You've created a lot of listings recently. Please try again later.",
    );
  }

  const result = await createListing(auth.user.id, parsed.data);
  if (!result.ok) return listingErrorResponse(result.error);
  return auth.finalize(jsonOk({ listing: result.listing }, { status: 201 }));
});
