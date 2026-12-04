import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { isUuid } from "@/server/listings/service";
import { limitListingVerificationActions, verificationErrors } from "@/server/verification/http";
import { cancelListingReview } from "@/server/verification/property";

type Ctx = RouteContext<"/api/listings/[listingId]/verification/cancel">;

/** POST /api/listings/:listingId/verification/cancel — withdraw a request, or remove a completed review. */
export const POST = apiRoute(
  "listing.verification.cancel",
  async (request: NextRequest, ctx: Ctx) => {
    const blocked = checkSameOrigin(request);
    if (blocked) return blocked;
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const { listingId } = await ctx.params;
    if (!isUuid(listingId)) return verificationErrors.listingNotFound();
    const limited = limitListingVerificationActions(auth);
    if (limited) return limited;
    const result = await cancelListingReview(auth.user.id, listingId);
    if (!result.ok) {
      return result.code === "not-found"
        ? verificationErrors.listingNotFound()
        : verificationErrors.nothingToCancel();
    }
    return auth.finalize(jsonOk({ check: result.check }));
  },
);
