import type { NextRequest } from "next/server";
import { updateProfileSchema } from "@/lib/profile/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { profileErrorResponse, profileNotFound, validationError } from "@/server/profile/http";
import { getOwnerProfile, updateProfile } from "@/server/profile/service";

/** GET /api/profile/me — the owner's full profile (private view). */
export const GET = apiRoute("profile.me", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const profile = await getOwnerProfile(auth.user.id);
  if (!profile) return profileNotFound();
  return auth.finalize(jsonOk({ profile }));
});

/**
 * PATCH /api/profile/me — partial update of the signed-in user's own profile.
 * There is no profile id in the URL or body: ownership comes from the session only.
 */
export const PATCH = apiRoute("profile.update", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = updateProfileSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  const result = await updateProfile(auth.user.id, parsed.data);
  if (!result.ok) return profileErrorResponse(result.error);
  return auth.finalize(jsonOk({ profile: result.profile }));
});
