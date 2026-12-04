import type { NextRequest } from "next/server";
import { reviewDecisionSchema } from "@/lib/verification/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonError, jsonOk } from "@/server/http/responses";
import { isUuid } from "@/server/listings/service";
import { validationError } from "@/server/messaging/http";
import { limitReviewerActions, verificationErrors } from "@/server/verification/http";
import { decideReview, listReviewQueue } from "@/server/verification/review";
import { reviewActionError } from "@/server/verification/review-http";
import { isVerificationReviewer } from "@/server/verification/roles";

type Ctx = RouteContext<"/api/review/verifications/[verificationId]/decision">;

/**
 * POST /api/review/verifications/:id/decision { decision: "VERIFIED" | "REJECTED", note? } — the
 * reviewer's decision. Declining needs a note for the owner (shown to the owner only). Approving
 * needs the listing to still be live. A reviewer can't decide on their own listing.
 */
export const POST = apiRoute(
  "review.verifications.decide",
  async (request: NextRequest, ctx: Ctx) => {
    const blocked = checkSameOrigin(request);
    if (blocked) return blocked;
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    if (!(await isVerificationReviewer(auth.user.id))) return verificationErrors.notFound();
    const { verificationId } = await ctx.params;
    if (!isUuid(verificationId)) return verificationErrors.notFound();
    const body = await readJsonBody(request, 4 * 1024);
    if (!body.ok) return body.response;
    const parsed = reviewDecisionSchema.safeParse(body.body);
    if (!parsed.success) return validationError(parsed.error, "decision", "Check the decision.");
    const note = parsed.data.note || null;
    if (parsed.data.decision === "REJECTED" && !note) {
      return jsonError(400, "VALIDATION_ERROR", "Tell the owner what to change.", {
        fieldErrors: { note: "Add a note for the owner." },
      });
    }
    const limited = limitReviewerActions(auth);
    if (limited) return limited;
    const result = await decideReview(auth.user.id, verificationId, parsed.data.decision, note);
    if (!result.ok) return reviewActionError(result.code);
    return auth.finalize(jsonOk({ queue: await listReviewQueue(auth.user.id) }));
  },
);
