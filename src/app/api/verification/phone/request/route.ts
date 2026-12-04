import type { NextRequest } from "next/server";
import { phoneRequestSchema } from "@/lib/verification/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { validationError } from "@/server/messaging/http";
import { limitPhoneRequests, verificationErrors } from "@/server/verification/http";
import { phoneCheckView, requestPhoneCode } from "@/server/verification/phone";
import { isSmsAvailable } from "@/server/verification/sms";

/**
 * POST /api/verification/phone/request { phone } — texts a 6-digit code to an Indian mobile
 * number (asking again is "resend": the old code stops working). Never says whether the number is
 * used on another account. 409 PHONE_UNAVAILABLE while no SMS provider is configured; 429 within
 * 60 s of the last code, after 5 codes an hour, or 5 codes to one number a day.
 */
export const POST = apiRoute("verification.phone.request", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  if (!isSmsAvailable()) return verificationErrors.phoneUnavailable();
  const body = await readJsonBody(request, 1024);
  if (!body.ok) return body.response;
  const parsed = phoneRequestSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error, "phone", "Check your phone number.");
  const limited = limitPhoneRequests(auth);
  if (limited) return limited;
  const result = await requestPhoneCode(auth.user.id, parsed.data.phone);
  if (!result.ok) {
    switch (result.code) {
      case "unavailable":
        return verificationErrors.phoneUnavailable();
      case "already-verified":
        return verificationErrors.phoneAlreadyVerified();
      case "too-soon":
        return verificationErrors.resendTooSoon(result.retryAfterSeconds ?? 60);
      case "number-limit":
        return verificationErrors.numberLimit();
      case "send-failed":
        return verificationErrors.sendFailed();
    }
  }
  return auth.finalize(jsonOk({ phone: await phoneCheckView(auth.user.id) }));
});
