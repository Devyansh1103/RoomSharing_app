import type { NextRequest } from "next/server";
import { createInquirySchema } from "@/lib/inquiries/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonError, jsonOk } from "@/server/http/responses";
import { createErrorResponse, limitInquiryCreates } from "@/server/inquiries/http";
import { createInquiry, getInquiry } from "@/server/inquiries/service";

/**
 * POST /api/listings/:listingId/inquiries { message?: string } — ask the provider of an active
 * listing about the room. The recipient is the listing's owner, looked up on the server; the
 * body may carry only the optional introduction. 201 with the inquiry as the sender sees it.
 * Creates no roommate like, match, saved listing or conversation.
 */
export const POST = apiRoute(
  "inquiries.create",
  async (request: NextRequest, ctx: RouteContext<"/api/listings/[listingId]/inquiries">) => {
    const blocked = checkSameOrigin(request);
    if (blocked) return blocked;
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request);
    if (!body.ok) return body.response;
    const parsed = createInquirySchema.safeParse(body.body ?? {});
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.length > 0 ? String(issue.path[0]) : "message";
        fieldErrors[key] ??=
          issue.code === "unrecognized_keys" ? "Only a message can be sent." : issue.message;
      }
      return jsonError(400, "VALIDATION_ERROR", "Check your message and try again.", {
        fieldErrors,
      });
    }
    const limited = limitInquiryCreates(auth);
    if (limited) return limited;
    const { listingId } = await ctx.params;
    const result = await createInquiry(auth.user.id, listingId, parsed.data.message);
    if (!result.ok) return createErrorResponse(result.error);
    const inquiry = await getInquiry(auth.user.id, result.inquiryId);
    return auth.finalize(jsonOk({ inquiry }, { status: 201 }));
  },
);
