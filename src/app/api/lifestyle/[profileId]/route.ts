import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";
import { getPublicLifestyle } from "@/server/lifestyle/service";

/**
 * GET /api/lifestyle/:profileId — another member's shared lifestyle summary (addressed by
 * profile id; account ids are never used publicly). Only "On my profile" answers of a
 * Discoverable profile; Limited → empty and `restricted: true`; Hidden/unknown/inactive → 404.
 */
export const GET = apiRoute(
  "lifestyle.public",
  async (request: NextRequest, ctx: RouteContext<"/api/lifestyle/[profileId]">) => {
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const { profileId } = await ctx.params;
    const result = await getPublicLifestyle(auth.user.id, profileId);
    if (!result) return jsonError(404, "NOT_FOUND", "This profile isn't available.");
    return auth.finalize(jsonOk({ lifestyle: result.summary, restricted: result.restricted }));
  },
);
