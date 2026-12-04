import type { NextRequest } from "next/server";
import { CONSENT_VERSIONS } from "@/lib/verification/catalog";
import { consentSchema } from "@/lib/verification/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { isUuid } from "@/server/listings/service";
import { validationError } from "@/server/messaging/http";
import {
  limitListingVerificationActions,
  limitVerificationReads,
  verificationErrors,
} from "@/server/verification/http";
import { listingCheckView, requestListingReview } from "@/server/verification/property";

type Ctx = RouteContext<"/api/listings/[listingId]/verification">;
const schema = consentSchema(CONSENT_VERSIONS.PROPERTY);

/** GET /api/listings/:listingId/verification — the owner's view of the listing's review (404 for anyone else). */
export const GET = apiRoute("listing.verification.get", async (request: NextRequest, ctx: Ctx) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const { listingId } = await ctx.params;
  if (!isUuid(listingId)) return verificationErrors.listingNotFound();
  const limited = limitVerificationReads(auth);
  if (limited) return limited;
  const check = await listingCheckView(auth.user.id, listingId);
  if (!check) return verificationErrors.listingNotFound();
  return auth.finalize(jsonOk({ check }));
});

/**
 * POST /api/listings/:listingId/verification { consent: true, consentVersion } — the owner asks
 * for a review of a live listing (needs a confirmed email). Goes to the reviewers' queue.
 */
export const POST = apiRoute(
  "listing.verification.request",
  async (request: NextRequest, ctx: Ctx) => {
    const blocked = checkSameOrigin(request);
    if (blocked) return blocked;
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const { listingId } = await ctx.params;
    if (!isUuid(listingId)) return verificationErrors.listingNotFound();
    const body = await readJsonBody(request, 1024);
    if (!body.ok) return body.response;
    const parsed = schema.safeParse(body.body);
    if (!parsed.success) {
      return validationError(parsed.error, "consent", "Please confirm to continue.");
    }
    const limited = limitListingVerificationActions(auth);
    if (limited) return limited;
    const result = await requestListingReview(auth.user.id, listingId);
    if (!result.ok) {
      return result.code === "not-found"
        ? verificationErrors.listingNotFound()
        : verificationErrors.notEligible(result.reason);
    }
    return auth.finalize(jsonOk({ check: result.check }));
  },
);
