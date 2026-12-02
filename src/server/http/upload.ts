import "server-only";
import type { NextRequest } from "next/server";

export type UploadBody =
  { ok: true; data: Buffer } | { ok: false; reason: "too-large" | "empty" | "unsupported-type" };

/**
 * Reads a raw binary request body with a hard size cap, stopping as soon as the cap is
 * exceeded (the declared Content-Length is checked first but not trusted). The declared
 * Content-Type must be on the allow-list; the actual format is verified separately.
 */
export async function readUpload(
  request: NextRequest,
  { maxBytes, acceptedTypes }: { maxBytes: number; acceptedTypes: readonly string[] },
): Promise<UploadBody> {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!acceptedTypes.includes(type)) return { ok: false, reason: "unsupported-type" };

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, reason: "too-large" };
  if (!request.body) return { ok: false, reason: "empty" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, reason: "too-large" };
    }
    chunks.push(value);
  }
  if (total === 0) return { ok: false, reason: "empty" };
  return { ok: true, data: Buffer.concat(chunks) };
}
