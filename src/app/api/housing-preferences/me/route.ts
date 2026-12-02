import type { NextRequest } from "next/server";
import { updateHousingSchema } from "@/lib/housing/validation";
import { requireApiUser } from "@/server/auth/guard";
import {
  housingErrorResponse,
  housingNotFound,
  housingValidationError,
  noProfile,
} from "@/server/housing/http";
import { deleteHousing, getOwnerHousing, updateHousing } from "@/server/housing/service";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";

/** GET /api/housing-preferences/me — my housing preferences (owner view). */
export const GET = apiRoute("housing.me", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const result = await getOwnerHousing(auth.user.id);
  if (!result.ok) return result.code === "no-profile" ? noProfile() : housingNotFound();
  return auth.finalize(jsonOk({ housing: result.housing }));
});

/** PATCH /api/housing-preferences/me — partial, versioned update of my own preferences. */
export const PATCH = apiRoute("housing.update", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request, 32 * 1024);
  if (!body.ok) return body.response;
  const parsed = updateHousingSchema.safeParse(body.body);
  if (!parsed.success) return housingValidationError(parsed.error);

  const result = await updateHousing(auth.user.id, parsed.data);
  if (!result.ok) return housingErrorResponse(result.error);
  return auth.finalize(jsonOk({ housing: result.housing }));
});

/** DELETE /api/housing-preferences/me — remove all my housing preferences. Idempotent. */
export const DELETE = apiRoute("housing.delete", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const result = await deleteHousing(auth.user.id);
  if (!result.ok) return noProfile();
  return auth.finalize(jsonOk({ deleted: result.deleted }));
});
