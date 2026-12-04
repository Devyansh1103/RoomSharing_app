import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { limitIdentityActions, verificationErrors } from "@/server/verification/http";
import { cancelIdentity, identityCheckView } from "@/server/verification/identity";

/**
 * POST /api/verification/identity/cancel — stops a check in progress, or withdraws a completed
 * one: the badge is removed at once and the consent is marked withdrawn.
 */
export const POST = apiRoute("verification.identity.cancel", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitIdentityActions(auth);
  if (limited) return limited;
  const result = await cancelIdentity(auth.user.id);
  if (!result.ok) return verificationErrors.nothingToCancel();
  return auth.finalize(jsonOk({ identity: await identityCheckView(auth.user.id) }));
});
