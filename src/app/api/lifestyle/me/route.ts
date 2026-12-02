import type { NextRequest } from "next/server";
import { updateLifestyleSchema } from "@/lib/lifestyle/validation";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { checkSameOrigin, readJsonBody } from "@/server/http/request";
import { jsonOk } from "@/server/http/responses";
import {
  lifestyleErrorResponse,
  lifestyleNotFound,
  lifestyleValidationError,
  noProfile,
} from "@/server/lifestyle/http";
import { deleteLifestyle, getOwnerLifestyle, updateLifestyle } from "@/server/lifestyle/service";

/** GET /api/lifestyle/me — all of my answers, visibility and importance (owner view). */
export const GET = apiRoute("lifestyle.me", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const result = await getOwnerLifestyle(auth.user.id);
  if (!result.ok) return result.code === "no-profile" ? noProfile() : lifestyleNotFound();
  return auth.finalize(jsonOk({ lifestyle: result.lifestyle }));
});

/** PATCH /api/lifestyle/me — partial update of my own answers/settings (versioned). */
export const PATCH = apiRoute("lifestyle.update", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody(request, 32 * 1024);
  if (!body.ok) return body.response;
  const parsed = updateLifestyleSchema.safeParse(body.body);
  if (!parsed.success) return lifestyleValidationError(parsed.error);

  const result = await updateLifestyle(auth.user.id, parsed.data);
  if (!result.ok) return lifestyleErrorResponse(result.error);
  return auth.finalize(jsonOk({ lifestyle: result.lifestyle }));
});

/** DELETE /api/lifestyle/me — remove all my lifestyle answers. Idempotent. */
export const DELETE = apiRoute("lifestyle.delete", async (request: NextRequest) => {
  const blocked = checkSameOrigin(request);
  if (blocked) return blocked;
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const result = await deleteLifestyle(auth.user.id);
  if (!result.ok) return noProfile();
  return auth.finalize(jsonOk({ deleted: result.deleted }));
});
