import type { NextRequest } from "next/server";
import { parseDiscoveryQuery } from "@/lib/discovery/query";
import { requireApiUser } from "@/server/auth/guard";
import { badCursor, limitReads, noProfileForDiscovery, queryError } from "@/server/discovery/http";
import { listRoommates } from "@/server/discovery/roommates";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";

/**
 * GET /api/discovery/roommates?<filters>&sort=&cursor=&limit= — people to discover, excluding
 * the viewer and anyone they already liked or passed. Filters match shared values only.
 */
export const GET = apiRoute("discovery.roommates", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitReads(auth);
  if (limited) return limited;
  const parsed = parseDiscoveryQuery("roommates", request.nextUrl.searchParams);
  if (!parsed.ok) return queryError(parsed.fieldErrors);
  const result = await listRoommates(auth.user.id, parsed.query);
  if (!result.ok) return result.code === "no-profile" ? noProfileForDiscovery() : badCursor();
  return auth.finalize(jsonOk(result.page));
});
