import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { POST as createPost } from "@/app/api/profile/route";
import { DELETE as photoDelete, PUT as photoPut } from "@/app/api/profile/me/photo/route";
import { GET as photoGet } from "@/app/api/profile-photos/[photoId]/route";
import { getDb } from "@/server/db";
import { getPhotoStorage } from "@/server/media/storage";
import { apiRequest, json, newSignedInUser, setupTestDatabase } from "./helpers";

setupTestDatabase();

async function makeImage(
  format: "jpeg" | "png" | "webp",
  width = 600,
  height = 400,
  withGps = false,
): Promise<Buffer> {
  let image = sharp({
    create: { width, height, channels: 3, background: { r: 40, g: 120, b: 100 } },
  });
  if (withGps) {
    image = image.withExif({
      IFD0: { Make: "TestCam", Copyright: "secret-owner-name" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "12/1 58/1 0/1",
        GPSLongitudeRef: "E",
        GPSLongitude: "77/1 35/1 0/1",
      },
    });
  }
  return image.toFormat(format).toBuffer();
}

const put = (
  cookie: string | undefined,
  bytes: Uint8Array,
  type: string,
  headers: Record<string, string> = {},
) =>
  photoPut(
    apiRequest("/api/profile/me/photo", {
      method: "PUT",
      rawBody: bytes,
      cookie,
      headers: { "content-type": type, ...headers },
    }),
    undefined,
  );
const del = (cookie: string) =>
  photoDelete(apiRequest("/api/profile/me/photo", { method: "DELETE", cookie }), undefined);
const getPhoto = (cookie: string, id: string) =>
  photoGet(apiRequest(`/api/profile-photos/${id}`, { cookie }), {
    params: Promise.resolve({ photoId: id }),
  });

async function withProfile(tag: string, visibility = "DISCOVERABLE") {
  const user = await newSignedInUser(tag);
  const response = await createPost(
    apiRequest("/api/profile", {
      body: { displayName: "Kabir", occupationCategory: "WORKING_PROFESSIONAL", visibility },
      cookie: user.cookie,
    }),
    undefined,
  );
  expect(response.status).toBe(201);
  return user;
}

type Photo = { id: string; url: string; width: number; height: number; moderationStatus: string };
const photoOf = async (response: Response) => (await json(response)).photo as Photo;

describe("PUT /api/profile/me/photo", () => {
  it("requires a session and an existing profile", async () => {
    const jpeg = await makeImage("jpeg");
    expect((await put(undefined, jpeg, "image/jpeg")).status).toBe(401);
    const { cookie } = await newSignedInUser("noprofile");
    const response = await put(cookie, jpeg, "image/jpeg");
    expect(response.status).toBe(404);
    expect((await json(response)).error).toMatchObject({ code: "PROFILE_NOT_FOUND" });
  });

  it.each(["jpeg", "png", "webp"] as const)(
    "accepts %s and stores a re-encoded WebP",
    async (format) => {
      const { cookie } = await withProfile(`ok-${format}`);
      const response = await put(cookie, await makeImage(format, 2000, 1500), `image/${format}`);
      expect(response.status).toBe(200);
      const photo = await photoOf(response);
      expect(photo).toMatchObject({ width: 1024, height: 768, moderationStatus: "PENDING" });
      expect(photo.url).toBe(`/api/profile-photos/${photo.id}`);

      const row = await getDb().profilePhoto.findUniqueOrThrow({ where: { id: photo.id } });
      expect(row.storageKey).toMatch(/^profile-photos\/[a-f0-9]{32}\.webp$/);
      expect(row.contentType).toBe("image/webp");
    },
  );

  it("strips EXIF metadata, including GPS location", async () => {
    const { cookie } = await withProfile("exif");
    const original = await makeImage("jpeg", 800, 600, true);
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const photo = await photoOf(await put(cookie, original, "image/jpeg"));
    const served = Buffer.from(await (await getPhoto(cookie, photo.id)).arrayBuffer());
    const meta = await sharp(served).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(served.includes(Buffer.from("secret-owner-name"))).toBe(false);
  });

  it("rejects types by content, not by label", async () => {
    const { cookie } = await withProfile("types");
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
    const html = Buffer.from("<html><body>hi</body></html>");

    expect((await put(cookie, await makeImage("jpeg"), "text/plain")).status).toBe(415);
    expect((await put(cookie, await makeImage("jpeg"), "image/svg+xml")).status).toBe(415);
    expect((await put(cookie, svg, "image/png")).status).toBe(415); // SVG renamed as PNG
    expect((await put(cookie, gif, "image/jpeg")).status).toBe(415); // GIF renamed as JPEG
    expect((await put(cookie, html, "image/webp")).status).toBe(415);
    expect(await getDb().profilePhoto.count()).toBe(0);
  });

  it("rejects a file with a valid signature but corrupt content (422)", async () => {
    const { cookie } = await withProfile("corrupt");
    const fake = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(500, 7),
    ]);
    const response = await put(cookie, fake, "image/png");
    expect(response.status).toBe(422);
    expect((await json(response)).error).toMatchObject({ code: "INVALID_IMAGE" });
  });

  it("rejects oversized uploads (413) before processing", async () => {
    const { cookie } = await withProfile("big");
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(5 * 1024 * 1024)]);
    const response = await put(cookie, big, "image/jpeg");
    expect(response.status).toBe(413);
    expect((await json(response)).error).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
  });

  it("rejects images that are too small, oddly shaped, or empty (422)", async () => {
    const { cookie } = await withProfile("dims");
    expect((await put(cookie, await makeImage("png", 150, 150), "image/png")).status).toBe(422);
    expect((await put(cookie, await makeImage("png", 1200, 300), "image/png")).status).toBe(422);
    expect((await put(cookie, new Uint8Array(0), "image/png")).status).toBe(422);
  });

  it("replaces the previous photo: new id, old URL gone, old bytes deleted", async () => {
    const { cookie } = await withProfile("replace");
    const first = await photoOf(await put(cookie, await makeImage("jpeg"), "image/jpeg"));
    const second = await photoOf(await put(cookie, await makeImage("png"), "image/png"));
    expect(second.id).not.toBe(first.id);
    expect((await getPhoto(cookie, first.id)).status).toBe(404);
    expect((await getPhoto(cookie, second.id)).status).toBe(200);
    expect(await getDb().profilePhoto.count()).toBe(1);
    expect(await getDb().mediaObject.count()).toBe(1);
  });

  it("keeps the previous photo when storing the new one fails", async () => {
    const { cookie } = await withProfile("fail");
    const first = await photoOf(await put(cookie, await makeImage("jpeg"), "image/jpeg"));
    const spy = vi.spyOn(getPhotoStorage(), "put").mockRejectedValueOnce(new Error("disk full"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await put(cookie, await makeImage("png"), "image/png");
    spy.mockRestore();
    vi.restoreAllMocks();
    expect(failed.status).toBe(500);
    expect(JSON.stringify(await json(failed))).not.toMatch(/disk full/);
    expect((await getPhoto(cookie, first.id)).status).toBe(200);
    expect(await getDb().profilePhoto.count()).toBe(1);
  });

  it("refuses cross-site uploads", async () => {
    const { cookie } = await withProfile("csrf");
    const response = await put(cookie, await makeImage("jpeg"), "image/jpeg", {
      origin: "https://evil.example",
    });
    expect(response.status).toBe(403);
  });

  it("rate-limits uploads per user", async () => {
    const { cookie } = await withProfile("flood");
    const small = await makeImage("webp", 300, 300);
    for (let i = 0; i < 20; i++) expect((await put(cookie, small, "image/webp")).status).toBe(200);
    expect((await put(cookie, small, "image/webp")).status).toBe(429);
  });
});

describe("DELETE /api/profile/me/photo", () => {
  it("removes the photo and its bytes; idempotent", async () => {
    const { cookie } = await withProfile("remove");
    const photo = await photoOf(await put(cookie, await makeImage("jpeg"), "image/jpeg"));
    const response = await del(cookie);
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ removed: true });
    expect((await getPhoto(cookie, photo.id)).status).toBe(404);
    expect(await getDb().mediaObject.count()).toBe(0);
    expect(await json(await del(cookie))).toEqual({ removed: false });
  });
});

describe("GET /api/profile-photos/:id (access control)", () => {
  it("serves the owner's photo with safe headers", async () => {
    const { cookie } = await withProfile("headers");
    const photo = await photoOf(await put(cookie, await makeImage("jpeg"), "image/jpeg"));
    const response = await getPhoto(cookie, photo.id);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toMatch(/^private/);
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("shows others only approved photos of visible, active profiles", async () => {
    const owner = await withProfile("vis-owner", "DISCOVERABLE");
    const viewer = await newSignedInUser("vis-viewer");
    const photo = await photoOf(await put(owner.cookie, await makeImage("jpeg"), "image/jpeg"));

    // Pending moderation: owner only (KB §16 — others see a placeholder).
    expect((await getPhoto(owner.cookie, photo.id)).status).toBe(200);
    expect((await getPhoto(viewer.cookie, photo.id)).status).toBe(404);

    await getDb().profilePhoto.update({
      where: { id: photo.id },
      data: { moderationStatus: "APPROVED" },
    });
    expect((await getPhoto(viewer.cookie, photo.id)).status).toBe(200);

    const profile = await getDb().profile.findUniqueOrThrow({ where: { userId: owner.userId } });
    await getDb().profile.update({ where: { id: profile.id }, data: { visibility: "LIMITED" } });
    expect((await getPhoto(viewer.cookie, photo.id)).status).toBe(200);

    await getDb().profile.update({ where: { id: profile.id }, data: { visibility: "HIDDEN" } });
    expect((await getPhoto(viewer.cookie, photo.id)).status).toBe(404);
    expect((await getPhoto(owner.cookie, photo.id)).status).toBe(200);

    await getDb().profile.update({
      where: { id: profile.id },
      data: { visibility: "DISCOVERABLE" },
    });
    await getDb().profilePhoto.update({
      where: { id: photo.id },
      data: { moderationStatus: "REJECTED" },
    });
    expect((await getPhoto(viewer.cookie, photo.id)).status).toBe(404);

    await getDb().profilePhoto.update({
      where: { id: photo.id },
      data: { moderationStatus: "APPROVED" },
    });
    await getDb().user.update({ where: { id: owner.userId }, data: { status: "SUSPENDED" } });
    expect((await getPhoto(viewer.cookie, photo.id)).status).toBe(404);
  });

  it("answers 404 for unknown or malformed ids and 401 without a session", async () => {
    const { cookie } = await newSignedInUser("lookup");
    expect((await getPhoto(cookie, crypto.randomUUID())).status).toBe(404);
    expect((await getPhoto(cookie, "../../etc/passwd")).status).toBe(404);
    const anon = await photoGet(apiRequest(`/api/profile-photos/${crypto.randomUUID()}`), {
      params: Promise.resolve({ photoId: crypto.randomUUID() }),
    });
    expect(anon.status).toBe(401);
  });

  it("deleting the account deletes the stored image bytes (cascade + trigger)", async () => {
    const owner = await withProfile("cascade");
    await put(owner.cookie, await makeImage("jpeg"), "image/jpeg");
    expect(await getDb().mediaObject.count()).toBe(1);
    await getDb().user.delete({ where: { id: owner.userId } });
    expect(await getDb().profilePhoto.count()).toBe(0);
    expect(await getDb().mediaObject.count()).toBe(0);
  });
});
