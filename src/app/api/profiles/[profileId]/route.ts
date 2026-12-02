import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";
import { getPublicProfile } from "@/server/profile/service";

/**
 * GET /api/profiles/:profileId — another member's public profile. Signed-in members
 * only. Unknown, Hidden and inactive profiles all answer the same 404.
 */
export const GET = apiRoute(
  "profile.public",
  async (request: NextRequest, ctx: RouteContext<"/api/profiles/[profileId]">) => {
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const { profileId } = await ctx.params;
    const profile = await getPublicProfile(auth.user.id, profileId);
    if (!profile) return jsonError(404, "NOT_FOUND", "This profile isn't available.");
    return auth.finalize(jsonOk({ profile }));
  },
);
