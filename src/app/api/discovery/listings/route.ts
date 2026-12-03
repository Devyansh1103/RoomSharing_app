import type { NextRequest } from "next/server";
import { parseDiscoveryQuery } from "@/lib/discovery/query";
import { requireApiUser } from "@/server/auth/guard";
import { badCursor, limitReads, queryError } from "@/server/discovery/http";
import { listDiscoveryListings } from "@/server/discovery/listings";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";

/**
 * GET /api/discovery/listings?<filters>&sort=&cursor=&limit= — active listings of other
 * members (public view), each with the viewer's saved state.
 */
export const GET = apiRoute("discovery.listings", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitReads(auth);
  if (limited) return limited;
  const parsed = parseDiscoveryQuery("listings", request.nextUrl.searchParams);
  if (!parsed.ok) return queryError(parsed.fieldErrors);
  const result = await listDiscoveryListings(auth.user.id, parsed.query);
  if (!result.ok) return badCursor();
  return auth.finalize(jsonOk(result.page));
});
