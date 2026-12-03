import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonError, jsonOk } from "@/server/http/responses";
import { badInquiryCursor, limitInquiryReads } from "@/server/inquiries/http";
import { listReceivedInquiries } from "@/server/inquiries/service";
import { parseLimit } from "@/server/matching/http";

/**
 * GET /api/inquiries/received?cursor=&limit= — Inquiries about the signed-in user's own listings, newest first. Ownership comes from the database.
 * `limit` 1–50 (default 20); `cursor` from `nextCursor`.
 */
export const GET = apiRoute("inquiries.received", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitInquiryReads(auth);
  if (limited) return limited;
  const params = request.nextUrl.searchParams;
  const limit = parseLimit(params.get("limit"));
  if (limit === "invalid") {
    return jsonError(400, "VALIDATION_ERROR", "Ask for between 1 and 50 inquiries.", {
      fieldErrors: { limit: "Use a whole number from 1 to 50." },
    });
  }
  const cursor = params.get("cursor") || null;
  if (cursor && cursor.length > 512) return badInquiryCursor();
  const result = await listReceivedInquiries(auth.user.id, { cursor, limit: limit ?? undefined });
  if (!result.ok) return badInquiryCursor();
  return auth.finalize(jsonOk(result.page));
});
