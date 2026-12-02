import type { NextRequest } from "next/server";
import { createHousingSchema } from "@/lib/housing/validation";
import { requireApiUser } from "@/server/auth/guard";
import { housingErrorResponse, housingValidationError } from "@/server/housing/http";
import { createHousing } from "@/server/housing/service";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";

/** POST /api/housing-preferences — create the signed-in user's housing preferences. */
export const POST = apiRoute("housing.create", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request, 32 * 1024);
  if (!body.ok) return body.response;
  const parsed = createHousingSchema.safeParse(body.body);
  if (!parsed.success) return housingValidationError(parsed.error);

  const result = await createHousing(auth.user.id, parsed.data);
  if (!result.ok) return housingErrorResponse(result.error);
  return auth.finalize(jsonOk({ housing: result.housing }, { status: 201 }));
});
