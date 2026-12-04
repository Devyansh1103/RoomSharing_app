import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { limitPhoneChecks, verificationErrors } from "@/server/verification/http";
import { cancelPhone, phoneCheckView } from "@/server/verification/phone";

/**
 * POST /api/verification/phone/cancel — stops a check in progress, or removes a confirmed number
 * (the badge goes, and the number is deleted from the check).
 */
export const POST = apiRoute("verification.phone.cancel", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitPhoneChecks(auth);
  if (limited) return limited;
  const result = await cancelPhone(auth.user.id);
  if (!result.ok) return verificationErrors.nothingToCancel();
  return auth.finalize(jsonOk({ phone: await phoneCheckView(auth.user.id) }));
});
