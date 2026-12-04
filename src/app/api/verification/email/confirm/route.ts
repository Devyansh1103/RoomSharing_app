import type { NextRequest } from "next/server";
import { emailConfirmSchema } from "@/lib/verification/validation";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, clientAddress, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { confirmEmailVerification } from "@/server/verification/email";
import { limitEmailConfirms, verificationErrors } from "@/server/verification/http";

/**
 * POST /api/verification/email/confirm { token } — confirms the address the link was sent to.
 * No session needed (the link may be opened on another device): the unguessable, single-use
 * token is the proof. Every failure (malformed, unknown, expired, used, address changed) is the
 * same 400, so nothing can be learned by probing. Limited per client address.
 */
export const POST = apiRoute("verification.email.confirm", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const limited = limitEmailConfirms(clientAddress(request));
  if (limited) return limited;
  const body = await readJsonBody(request, 1024);
  if (!body.ok) return body.response;
  const parsed = emailConfirmSchema.safeParse(body.body);
  if (!parsed.success) return verificationErrors.linkInvalid();
  const result = await confirmEmailVerification(parsed.data.token);
  if (!result.ok) return verificationErrors.linkInvalid();
  return jsonOk({ confirmed: true });
});
