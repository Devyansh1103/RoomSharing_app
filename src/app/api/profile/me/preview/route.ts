import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { profileNotFound } from "@/server/profile/http";
import { getProfilePreview } from "@/server/profile/service";

/** GET /api/profile/me/preview — how other signed-in members currently see your profile. */
export const GET = apiRoute("profile.preview", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const preview = await getProfilePreview(auth.user.id);
  if (!preview) return profileNotFound();
  return auth.finalize(jsonOk({ preview }));
});
