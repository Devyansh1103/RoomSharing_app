import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { inquiryNotFound, limitInquiryReads } from "@/server/inquiries/http";
import { getInquiry } from "@/server/inquiries/service";

/**
 * GET /api/inquiries/:inquiryId — one inquiry from the viewer's side (`role` is "requester" or
 * "owner"). 404 INQUIRY_NOT_FOUND for anyone who didn't send it and doesn't own the listing.
 * Reading never changes the status; the owner's page marks it viewed with POST …/view.
 */
export const GET = apiRoute(
  "inquiries.detail",
  async (request: NextRequest, ctx: RouteContext<"/api/inquiries/[inquiryId]">) => {
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const limited = limitInquiryReads(auth);
    if (limited) return limited;
    const { inquiryId } = await ctx.params;
    const inquiry = await getInquiry(auth.user.id, inquiryId);
    if (!inquiry) return inquiryNotFound();
    return auth.finalize(jsonOk({ inquiry }));
  },
);
