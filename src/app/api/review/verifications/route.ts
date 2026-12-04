import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { limitReviewerActions, verificationErrors } from "@/server/verification/http";
import { listReviewQueue } from "@/server/verification/review";
import { isVerificationReviewer } from "@/server/verification/roles";

/**
 * GET /api/review/verifications — the listing review queue (oldest first, at most 50), excluding
 * the reviewer's own listings. Only for the VERIFICATION_REVIEWER role; 404 for everyone else.
 */
export const GET = apiRoute("review.verifications.list", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  if (!(await isVerificationReviewer(auth.user.id))) return verificationErrors.notFound();
  const limited = limitReviewerActions(auth);
  if (limited) return limited;
  return auth.finalize(jsonOk({ queue: await listReviewQueue(auth.user.id) }));
});
