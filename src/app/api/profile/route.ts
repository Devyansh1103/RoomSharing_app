import type { NextRequest } from "next/server";
import { createProfileSchema } from "@/lib/profile/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { profileErrorResponse, validationError } from "@/server/profile/http";
import { createProfile } from "@/server/profile/service";

/** POST /api/profile — create the signed-in user's profile (one per account). */
export const POST = apiRoute("profile.create", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = createProfileSchema.safeParse(body.body);
  if (!parsed.success) return validationError(parsed.error);

  const result = await createProfile(auth.user.id, parsed.data);
  if (!result.ok) return profileErrorResponse(result.error);
  return auth.finalize(jsonOk({ profile: result.profile }, { status: 201 }));
});
