import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { limitRoommateActions } from "@/server/discovery/http";
import { clearPasses } from "@/server/discovery/roommates";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";

/** DELETE /api/discovery/roommates/passes — "show people I passed again". Likes are kept. */
export const DELETE = apiRoute("discovery.passes.clear", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitRoommateActions(auth);
  if (limited) return limited;
  const cleared = await clearPasses(auth.user.id);
  return auth.finalize(jsonOk({ cleared }));
});
