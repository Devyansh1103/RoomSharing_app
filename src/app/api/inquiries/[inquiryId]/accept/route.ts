import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { actionErrorResponse, limitInquiryActions } from "@/server/inquiries/http";
import { applyInquiryAction } from "@/server/inquiries/service";

/**
 * POST /api/inquiries/:inquiryId/accept — The listing's owner says they're open to talking further. Not a reservation, booking, tenant selection, lease, payment or roommate match, and it creates no match or conversation. The listing must still be active.
 * No body. Idempotent: repeating it returns `changed: false`.
 */
export const POST = apiRoute(
  "inquiries.accept",
  async (request: NextRequest, ctx: RouteContext<"/api/inquiries/[inquiryId]/accept">) => {
    const blocked = checkSameOrigin(request);
    if (blocked) return blocked;
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const limited = limitInquiryActions(auth);
    if (limited) return limited;
    const { inquiryId } = await ctx.params;
    const result = await applyInquiryAction(auth.user.id, inquiryId, "accept");
    if (!result.ok) return actionErrorResponse(result.error);
    return auth.finalize(
      jsonOk({ inquiryId: result.inquiryId, status: result.status, changed: result.changed }),
    );
  },
);
