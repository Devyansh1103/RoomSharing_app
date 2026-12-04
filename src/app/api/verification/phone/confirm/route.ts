import type { NextRequest } from "next/server";
import { phoneConfirmSchema } from "@/lib/verification/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { validationError } from "@/server/messaging/http";
import { limitPhoneChecks, verificationErrors } from "@/server/verification/http";
import { confirmPhoneCode, phoneCheckView } from "@/server/verification/phone";

/**
 * POST /api/verification/phone/confirm { code } — checks the code for the signed-in person's
 * latest code. 400 CODE_INVALID with tries left; after 5 wrong tries the code stops working.
 * 409 PHONE_IN_USE only after a correct code, when the number is verified on another account.
 */
export const POST = apiRoute("verification.phone.confirm", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request, 1024);
  if (!body.ok) return body.response;
  const parsed = phoneConfirmSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error, "code", "Check the code.");
  const limited = limitPhoneChecks(auth);
  if (limited) return limited;
  const result = await confirmPhoneCode(auth.user.id, parsed.data.code);
  if (!result.ok) {
    switch (result.code) {
      case "no-code":
        return verificationErrors.noCodePending();
      case "expired":
        return verificationErrors.codeExpired();
      case "wrong-code":
        return verificationErrors.codeInvalid(result.attemptsLeft ?? 0);
      case "locked":
        return verificationErrors.codeLocked();
      case "in-use":
        return verificationErrors.phoneInUse();
    }
  }
  return auth.finalize(jsonOk({ phone: await phoneCheckView(auth.user.id) }));
});
