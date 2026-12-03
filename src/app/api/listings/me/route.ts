import type { NextRequest } from "next/server";
import { listStatusSchema } from "@/lib/listings/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";
import { listOwnerListings } from "@/server/listings/service";

/**
 * GET /api/listings/me?status=&cursor= — the signed-in user's own listings (summaries), most
 * recently changed first, 20 per page, with counts per status.
 */
export const GET = apiRoute("listing.mine", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const params = request.nextUrl.searchParams;
  const status = listStatusSchema.safeParse(params.get("status") ?? undefined);
  if (!status.success) return jsonError(400, "VALIDATION_ERROR", "Unknown listing status.");
  const cursor = params.get("cursor") ?? undefined;
  if (cursor !== undefined && cursor.length > 200) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid cursor.");
  }
  const result = await listOwnerListings(auth.user.id, { status: status.data, cursor });
  return auth.finalize(jsonOk(result));
});
