import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { limitVerificationReads } from "@/server/verification/http";
import { identityCheckView, refreshIdentityStatus } from "@/server/verification/identity";

/**
 * GET /api/verification/identity/status — the person's identity check. While one is in progress
 * the server asks the provider for its status first (in case a webhook is late): the result
 * always comes from the provider, never from the browser.
 */
export const GET = apiRoute("verification.identity.status", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitVerificationReads(auth);
  if (limited) return limited;
  await refreshIdentityStatus(auth.user.id);
  return auth.finalize(jsonOk({ identity: await identityCheckView(auth.user.id) }));
});
