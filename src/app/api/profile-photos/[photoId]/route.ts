import type { NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { apiRoute } from "@/server/http/handler";
import { jsonError } from "@/server/http/responses";
import { readPhotoForViewer } from "@/server/profile/photos";

/**
 * GET /api/profile-photos/:photoId — the image bytes, after an access check
 * (owner: always; others: approved photos of visible, active profiles). Photos are never
 * served from a public folder or a guessable URL.
 */
export const GET = apiRoute(
  "profile.photo.get",
  async (request: NextRequest, ctx: RouteContext<"/api/profile-photos/[photoId]">) => {
    const auth = await requireApiUser(request);
    if (!auth.ok) return auth.response;
    const { photoId } = await ctx.params;
    const photo = await readPhotoForViewer(auth.user.id, photoId);
    if (!photo) return jsonError(404, "NOT_FOUND", "Photo not found.");

    return new Response(new Uint8Array(photo.data), {
      status: 200,
      headers: {
        "Content-Type": photo.contentType,
        "Content-Length": String(photo.data.byteLength),
        // Per-user content: never stored by shared caches. Photo ids change on replace.
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Content-Disposition": "inline",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  },
);
