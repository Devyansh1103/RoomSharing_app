import type { NextRequest } from "next/server";
import { CONSENT_VERSIONS } from "@/lib/verification/catalog";
import { consentSchema } from "@/lib/verification/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { validationError } from "@/server/messaging/http";
import { appOrigin, limitIdentityActions, verificationErrors } from "@/server/verification/http";
import { startIdentity } from "@/server/verification/identity";
import { getIdentityProvider } from "@/server/verification/providers";

const schema = consentSchema(CONSENT_VERSIONS.IDENTITY);

/**
 * POST /api/verification/identity/start { consent: true, consentVersion } — records consent to the
 * current text and starts a check with the identity provider; returns `{ redirectUrl }` (the
 * provider's page). 409 IDENTITY_UNAVAILABLE while no provider is configured (nothing is
 * recorded). The result comes later from the provider, never from this request.
 */
export const POST = apiRoute("verification.identity.start", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  if (!getIdentityProvider()) return verificationErrors.identityUnavailable();
  const body = await readJsonBody(request, 1024);
  if (!body.ok) return body.response;
  const parsed = schema.safeParse(body.body);
  if (!parsed.success)
    return validationError(parsed.error, "consent", "Please confirm to continue.");
  const limited = limitIdentityActions(auth);
  if (limited) return limited;
  const result = await startIdentity(
    auth.user.id,
    `${appOrigin(request)}/settings/verification?identity=returned`,
  );
  if (!result.ok) {
    switch (result.code) {
      case "unavailable":
        return verificationErrors.identityUnavailable();
      case "already-verified":
        return verificationErrors.alreadyVerified();
      case "in-review":
        return verificationErrors.inProgress();
      case "provider-error":
        return verificationErrors.identityProviderError();
    }
  }
  return auth.finalize(jsonOk({ redirectUrl: result.redirectUrl }));
});
