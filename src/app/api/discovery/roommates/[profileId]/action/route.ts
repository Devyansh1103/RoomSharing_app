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
 * viewer's decision. Idempotent; a different action replaces the previous one. A like records
 * interest only: it does not create a match or a conversation (matching is Phase 8).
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
  return auth.finalize(jsonOk({ profileId, action: result.action, changed: result.changed }));
});

/** DELETE /api/discovery/roommates/:profileId/action — undo the viewer's decision. Idempotent. */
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
