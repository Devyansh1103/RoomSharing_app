import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { limitReads } from "@/server/discovery/http";
import { getDiscoveryListing } from "@/server/discovery/listings";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";

/**
 * GET /api/discovery/listings/:listingId — the public view of an active listing plus the
 * viewer's saved state. Drafts, pending, paused, rejected and archived listings are 404.
 */
export const GET = apiRoute(
  "discovery.listing",
  async (request: NextRequest, ctx: RouteContext<"/api/discovery/listings/[listingId]">) => {
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const limited = limitReads(auth);
    if (limited) return limited;
    const { listingId } = await ctx.params;
    const detail = await getDiscoveryListing(auth.user.id, listingId);
    if (!detail) return jsonError(404, "LISTING_NOT_FOUND", "This listing isn't available.");
    return auth.finalize(jsonOk(detail));
  },
);
