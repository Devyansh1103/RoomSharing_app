import type { NextRequest } from "next/server";
import { createLifestyleSchema } from "@/lib/lifestyle/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import { lifestyleErrorResponse, lifestyleValidationError } from "@/server/lifestyle/http";
import { createLifestyle } from "@/server/lifestyle/service";

/** POST /api/lifestyle — save the signed-in user's lifestyle answers for the first time. */
export const POST = apiRoute("lifestyle.create", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request, 32 * 1024);
  if (!body.ok) return body.response;
  const parsed = createLifestyleSchema.safeParse(body.body);
  if (!parsed.success) return lifestyleValidationError(parsed.error);

  const result = await createLifestyle(auth.user.id, parsed.data);
  if (!result.ok) return lifestyleErrorResponse(result.error);
  return auth.finalize(jsonOk({ lifestyle: result.lifestyle }, { status: 201 }));
});
