import "server-only";
import type { OwnerPhoto } from "@/lib/profile/types";
import { getDb } from "@/server/db";
import { isUniqueViolation } from "@/server/http/errors";
import type { ProcessedImage } from "@/server/media/image";
import { getPhotoStorage, newPhotoKey } from "@/server/media/storage";
import { log } from "@/server/logger";
import { photoUrl } from "./service";

/**
 * Main profile photo (position 0). Uploads always create a new random storage key and a
 * new photo id, so URLs change on every replace and a cached old photo is never mistaken
 * for the new one. New photos start PENDING moderation (decision D34).
 */
const MAIN = 0;

export type PhotoWriteResult =
  { ok: true; photo: OwnerPhoto } | { ok: false; code: "no-profile" | "conflict" };

export async function setMainPhoto(
  userId: string,
  image: ProcessedImage,
): Promise<PhotoWriteResult> {
  const db = getDb();
  const profile = await db.profile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) return { ok: false, code: "no-profile" };

  const storage = getPhotoStorage();
  const key = newPhotoKey();
  await storage.put(key, image.data, image.contentType);

  const replaced: { key: string | null } = { key: null };
  try {
    const photo = await db.$transaction(async (tx) => {
      const previous = await tx.profilePhoto.findUnique({
        where: { profileId_position: { profileId: profile.id, position: MAIN } },
        select: { id: true, storageKey: true },
      });
      if (previous) {
        replaced.key = previous.storageKey;
        await tx.profilePhoto.delete({ where: { id: previous.id } });
      }
      return tx.profilePhoto.create({
        data: {
          profileId: profile.id,
          position: MAIN,
          storageKey: key,
          contentType: image.contentType,
          width: image.width,
          height: image.height,
          byteSize: image.data.byteLength,
        },
        select: { id: true, width: true, height: true, moderationStatus: true },
      });
    });
    // Driver-agnostic cleanup (the DB driver's trigger has usually done this already).
    if (replaced.key) await storage.delete(replaced.key).catch(() => {});
    log.info("profile.photo_set", { userId, replaced: Boolean(replaced.key) });
    return {
      ok: true,
      photo: {
        id: photo.id,
        url: photoUrl(photo.id),
        width: photo.width,
        height: photo.height,
        moderationStatus: photo.moderationStatus,
      },
    };
  } catch (error) {
    await storage.delete(key).catch(() => {});
    // Two uploads racing for the same slot: one wins, the other is told to retry.
    if (isUniqueViolation(error)) return { ok: false, code: "conflict" };
    throw error;
  }
}

/** Removes the main photo. Returns false when there was nothing to remove. */
export async function removeMainPhoto(
  userId: string,
): Promise<{ ok: true; removed: boolean } | { ok: false; code: "no-profile" }> {
  const db = getDb();
  const profile = await db.profile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) return { ok: false, code: "no-profile" };
  const photo = await db.profilePhoto.findUnique({
    where: { profileId_position: { profileId: profile.id, position: MAIN } },
    select: { id: true, storageKey: true },
  });
  if (!photo) return { ok: true, removed: false };
  await db.profilePhoto.deleteMany({ where: { id: photo.id } });
  await getPhotoStorage()
    .delete(photo.storageKey)
    .catch(() => {});
  log.info("profile.photo_removed", { userId });
  return { ok: true, removed: true };
}

/**
 * Image bytes for a viewer, or null (→ 404) when they may not see it.
 * - The owner can always see their own photo, whatever its moderation state.
 * - Others only see an APPROVED main photo of an ACTIVE account whose profile is not
 *   Hidden — the same rule as the public profile (decision D34).
 */
export async function readPhotoForViewer(viewerUserId: string, photoId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(photoId)) return null;
  const photo = await getDb().profilePhoto.findUnique({
    where: { id: photoId },
    select: {
      storageKey: true,
      position: true,
      moderationStatus: true,
      profile: { select: { userId: true, visibility: true, user: { select: { status: true } } } },
    },
  });
  if (!photo) return null;
  const isOwner = photo.profile.userId === viewerUserId;
  const visibleToOthers =
    photo.position === MAIN &&
    photo.moderationStatus === "APPROVED" &&
    photo.profile.visibility !== "HIDDEN" &&
    photo.profile.user.status === "ACTIVE";
  if (!isOwner && !visibleToOthers) return null;
  const object = await getPhotoStorage().get(photo.storageKey);
  return object ? { ...object, isOwner } : null;
}
