import type { NextRequest } from "next/server";
import { roommateActionSchema } from "@/lib/discovery/validation";
import { requireApiUser } from "@/server/auth/guard";
import { actionErrorResponse, limitRoommateActions } from "@/server/discovery/http";
import { clearRoommateAction, setRoommateAction } from "@/server/discovery/roommates";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonError, jsonOk } from "@/server/http/responses";

type Ctx = RouteContext<"/api/discovery/roommates/[profileId]/action">;

/**
 * POST /api/discovery/roommates/:profileId/action { action: "LIKE" | "PASS" } — records the
 * viewer's decision. Idempotent; a different action replaces the previous one. When a like
 * meets the other person's like, the server creates the match and returns it as `match`
 * (Phase 8); otherwise `match` is null. A pass never creates one. 409 MATCH_EXISTS: the pair
 * is matched, so the like can't become a pass (unmatch instead).
 */
export const POST = apiRoute("discovery.action.set", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const parsed = roommateActionSchema.safeParse(body.body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Choose LIKE or PASS.", {
      fieldErrors: { action: "Choose LIKE or PASS." },
    });
  }
  const limited = limitRoommateActions(auth);
  if (limited) return limited;
  const { profileId } = await ctx.params;
  const result = await setRoommateAction(auth.user.id, profileId, parsed.data.action);
  if (!result.ok) return actionErrorResponse(result.error);
  return auth.finalize(
    jsonOk({ profileId, action: result.action, changed: result.changed, match: result.match }),
  );
});

/**
 * DELETE /api/discovery/roommates/:profileId/action — undo the viewer's decision. Idempotent.
 * 409 MATCH_EXISTS while the pair is matched.
 */
export const DELETE = apiRoute("discovery.action.undo", async (request: NextRequest, ctx: Ctx) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitRoommateActions(auth);
  if (limited) return limited;
  const { profileId } = await ctx.params;
  const result = await clearRoommateAction(auth.user.id, profileId);
  if (!result.ok) return actionErrorResponse(result.error);
  return auth.finalize(jsonOk({ profileId, action: null, changed: result.changed }));
});
