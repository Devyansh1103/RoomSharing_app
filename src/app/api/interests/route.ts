import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonOk } from "@/server/http/responses";
import { listInterests } from "@/server/profile/service";

/** GET /api/interests — the active interest catalog, ordered by category. */
export const GET = apiRoute("interests.list", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  return auth.finalize(jsonOk({ interests: await listInterests() }));
});
