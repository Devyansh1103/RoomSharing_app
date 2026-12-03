import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { limitReads } from "@/server/discovery/http";
import { getRoommateDetail } from "@/server/discovery/roommates";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";

/**
 * GET /api/discovery/roommates/:profileId — one discovery candidate's public profile and the
 * viewer's own like/pass (if any). People who aren't in discovery (hidden, inactive, no
 * housing preferences) answer 404, the same as unknown ids.
 */
export const GET = apiRoute(
  "discovery.roommate",
  async (request: NextRequest, ctx: RouteContext<"/api/discovery/roommates/[profileId]">) => {
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const limited = limitReads(auth);
    if (limited) return limited;
    const { profileId } = await ctx.params;
    const detail = await getRoommateDetail(auth.user.id, profileId);
    if (!detail) return jsonError(404, "NOT_FOUND", "This person isn't available in discovery.");
    return auth.finalize(jsonOk(detail));
  },
);
