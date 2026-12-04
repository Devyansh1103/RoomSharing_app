import type { NextRequest } from "next/server";
import { apiRoute } from "@/server/http/handler";
import { clientAddress } from "@/server/http/request";
import { jsonError, jsonOk } from "@/server/http/responses";
import { limitWebhooks } from "@/server/verification/http";
import { handleIdentityWebhook } from "@/server/verification/identity";

type Ctx = RouteContext<"/api/webhooks/verification/[provider]">;

const MAX_BODY_BYTES = 64 * 1024;
const PROVIDER_NAME = /^[a-z0-9-]{2,40}$/;

/**
 * POST /api/webhooks/verification/:provider — results from an identity provider. Server to
 * server: no session or cookies. The provider's signature and timestamp are checked over the raw
 * body before anything in it is trusted (401 otherwise); a repeated event id is acknowledged
 * without being applied again. 404 for a provider that isn't configured (none is, yet). The
 * response never echoes the body.
 */
export const POST = apiRoute("verification.webhook", async (request: NextRequest, ctx: Ctx) => {
  const limited = limitWebhooks(clientAddress(request));
  if (limited) return limited;
  const { provider } = await ctx.params;
  if (!PROVIDER_NAME.test(provider)) return jsonError(404, "NOT_FOUND", "Not found.");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) {
    return jsonError(413, "PAYLOAD_TOO_LARGE", "Too large.");
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return jsonError(413, "PAYLOAD_TOO_LARGE", "Too large.");
  }
  const result = await handleIdentityWebhook(provider, raw, request.headers);
  if (result.status === "unknown-provider") return jsonError(404, "NOT_FOUND", "Not found.");
  if (result.status === "unauthenticated") {
    return jsonError(401, "UNAUTHENTICATED", "Signature check failed.");
  }
  return jsonOk({ received: true });
});
