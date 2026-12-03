import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { actionErrorResponse, limitInquiryActions } from "@/server/inquiries/http";
import { applyInquiryAction } from "@/server/inquiries/service";

/**
 * POST /api/inquiries/:inquiryId/decline — The listing's owner says no. Final: the sender can't ask about this listing again.
 * No body. Idempotent: repeating it returns `changed: false`.
 */
export const POST = apiRoute(
  "inquiries.decline",
  async (request: NextRequest, ctx: RouteContext<"/api/inquiries/[inquiryId]/decline">) => {
    const blocked = checkSameOrigin(request);
    if (blocked) return blocked;
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const limited = limitInquiryActions(auth);
    if (limited) return limited;
    const { inquiryId } = await ctx.params;
    const result = await applyInquiryAction(auth.user.id, inquiryId, "decline");
    if (!result.ok) return actionErrorResponse(result.error);
    return auth.finalize(
      jsonOk({ inquiryId: result.inquiryId, status: result.status, changed: result.changed }),
    );
  },
);
