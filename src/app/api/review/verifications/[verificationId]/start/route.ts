import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { isUuid } from "@/server/listings/service";
import { reviewActionError } from "@/server/verification/review-http";
import { limitReviewerActions, verificationErrors } from "@/server/verification/http";
import { listReviewQueue, startReview } from "@/server/verification/review";
import { isVerificationReviewer } from "@/server/verification/roles";

type Ctx = RouteContext<"/api/review/verifications/[verificationId]/start">;

/** POST /api/review/verifications/:id/start — a reviewer takes a request (PENDING → IN_REVIEW). */
export const POST = apiRoute(
  "review.verifications.start",
  async (request: NextRequest, ctx: Ctx) => {
    const blocked = checkSameOrigin(request);
    if (blocked) return blocked;
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    if (!(await isVerificationReviewer(auth.user.id))) return verificationErrors.notFound();
    const { verificationId } = await ctx.params;
    if (!isUuid(verificationId)) return verificationErrors.notFound();
    const limited = limitReviewerActions(auth);
    if (limited) return limited;
    const result = await startReview(auth.user.id, verificationId);
    if (!result.ok) return reviewActionError(result.code);
    return auth.finalize(jsonOk({ queue: await listReviewQueue(auth.user.id) }));
  },
);
