import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { emailCheckView, requestEmailVerification } from "@/server/verification/email";
import { appOrigin, limitEmailRequests, verificationErrors } from "@/server/verification/http";

/**
 * POST /api/verification/email/request — emails a confirmation link to the signed-in person's
 * own address (never one from the request). Asking again sends a new link and the old one stops
 * working (this is also "resend"). 409 when already confirmed or when no email provider is
 * configured; 5 per hour.
 */
export const POST = apiRoute("verification.email.request", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  if (auth.user.emailVerified) return verificationErrors.emailAlreadyVerified();
  const limited = limitEmailRequests(auth);
  if (limited) return limited;
  const result = await requestEmailVerification(auth.user.id, appOrigin(request));
  if (!result.ok) {
    if (result.code === "already-verified") return verificationErrors.emailAlreadyVerified();
    if (result.code === "unavailable") return verificationErrors.emailUnavailable();
    if (result.code === "send-failed") return verificationErrors.sendFailed();
    return verificationErrors.notFound();
  }
  return auth.finalize(jsonOk({ email: await emailCheckView(auth.user.id) }));
});
