import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { LISTING_PHOTO_LIMITS, PHOTO_EDITABLE_STATUSES } from "@/lib/listings/catalog";
import type { OwnerListing } from "@/lib/listings/types";
import { getDb } from "@/server/db";
import { isUniqueViolation } from "@/server/http/errors";
import { log } from "@/server/logger";
import type { ProcessedImage } from "@/server/media/image";
import { getPhotoStorage, newPhotoKey } from "@/server/media/storage";
import { findOwnRow, isUuid, listingInclude, toOwner } from "./service";

/**
 * Listing photos. Bytes go through the same pipeline and storage interface as profile photos
 * (D33): re-encoded WebP, metadata stripped, random storage keys. New photos are PENDING and
 * shown to others only once APPROVED (D34). Position 0 is the cover.
 *
 * Changes to one listing's photos are serialised with a row lock on the listing, so two
 * uploads or a reorder racing each other can't produce duplicate or missing positions.
 */

export type PhotoError =
  | { code: "not-found" }
  | { code: "photo-not-found" }
  | { code: "not-editable"; current: OwnerListing }
  | { code: "limit" }
  | { code: "last-photo" }
  | { code: "bad-order" }
  | { code: "upload-race" };

type PhotoResult = { ok: true; listing: OwnerListing } | { ok: false; error: PhotoError };

async function lockListing(tx: Prisma.TransactionClient, listingId: string) {
  await tx.$queryRaw`SELECT 1 FROM "listings" WHERE "id" = ${listingId}::uuid FOR UPDATE`;
}

/** Rewrites positions to match `orderedIds` (two phases, so the unique index never clashes). */
async function writeOrder(tx: Prisma.TransactionClient, listingId: string, orderedIds: string[]) {
  await tx.listingPhoto.updateMany({
    where: { listingId },
    data: { position: { increment: 100 } },
  });
  for (const [position, id] of orderedIds.entries()) {
    await tx.listingPhoto.update({ where: { id }, data: { position } });
  }
}

async function loadEditable(userId: string, listingId: string) {
  const row = await findOwnRow(userId, listingId);
  if (!row) return { ok: false as const, error: { code: "not-found" as const } };
  if (!PHOTO_EDITABLE_STATUSES.includes(row.status)) {
    return {
      ok: false as const,
      error: { code: "not-editable" as const, current: toOwner(row) },
    };
  }
  return { ok: true as const, row };
}

async function fresh(listingId: string) {
  return toOwner(
    await getDb().listing.findUniqueOrThrow({ where: { id: listingId }, include: listingInclude }),
  );
}

export async function addListingPhoto(
  userId: string,
  listingId: string,
  image: ProcessedImage,
  category: string,
): Promise<PhotoResult & { photoId?: string }> {
  const loaded = await loadEditable(userId, listingId);
  if (!loaded.ok) return loaded;
  if (loaded.row.photos.length >= LISTING_PHOTO_LIMITS.maxPhotos) {
    return { ok: false, error: { code: "limit" } };
  }

  const storage = getPhotoStorage();
  const key = newPhotoKey("listing");
  await storage.put(key, image.data, image.contentType);
  try {
    const created = await getDb().$transaction(async (tx) => {
      await lockListing(tx, listingId);
      const count = await tx.listingPhoto.count({ where: { listingId } });
      if (count >= LISTING_PHOTO_LIMITS.maxPhotos) return null;
      return tx.listingPhoto.create({
        data: {
          listingId,
          position: count,
          category,
          storageKey: key,
          contentType: image.contentType,
          width: image.width,
          height: image.height,
          byteSize: image.data.byteLength,
        },
        select: { id: true },
      });
    });
    if (!created) {
      await storage.delete(key).catch(() => {});
      return { ok: false, error: { code: "limit" } };
    }
    log.info("listing.photo_added", { userId, listingId });
    return { ok: true, listing: await fresh(listingId), photoId: created.id };
  } catch (error) {
    await storage.delete(key).catch(() => {});
    if (isUniqueViolation(error)) return { ok: false, error: { code: "upload-race" } };
    throw error;
  }
}

export async function updateListingPhoto(
  userId: string,
  listingId: string,
  photoId: string,
  category: string,
): Promise<PhotoResult> {
  const loaded = await loadEditable(userId, listingId);
  if (!loaded.ok) return loaded;
  if (!isUuid(photoId) || !loaded.row.photos.some((p) => p.id === photoId)) {
    return { ok: false, error: { code: "photo-not-found" } };
  }
  await getDb().listingPhoto.updateMany({ where: { id: photoId, listingId }, data: { category } });
  return { ok: true, listing: await fresh(listingId) };
}

export async function removeListingPhoto(
  userId: string,
  listingId: string,
  photoId: string,
): Promise<PhotoResult> {
  const loaded = await loadEditable(userId, listingId);
  if (!loaded.ok) return loaded;
  const photo = isUuid(photoId) ? loaded.row.photos.find((p) => p.id === photoId) : undefined;
  if (!photo) return { ok: false, error: { code: "photo-not-found" } };
  // A live listing always keeps at least one photo (it was submitted with one).
  const live = loaded.row.status === "ACTIVE" || loaded.row.status === "PAUSED";
  if (live && loaded.row.photos.length <= 1) return { ok: false, error: { code: "last-photo" } };

  await getDb().$transaction(async (tx) => {
    await lockListing(tx, listingId);
    await tx.listingPhoto.deleteMany({ where: { id: photoId, listingId } });
    const remaining = await tx.listingPhoto.findMany({
      where: { listingId },
      orderBy: { position: "asc" },
      select: { id: true },
    });
    await writeOrder(
      tx,
      listingId,
      remaining.map((p) => p.id),
    );
  });
  // Driver-agnostic cleanup (the DB driver's trigger has usually done this already).
  await getPhotoStorage()
    .delete(photo.storageKey)
    .catch(() => {});
  log.info("listing.photo_removed", { userId, listingId });
  return { ok: true, listing: await fresh(listingId) };
}

/** `order` must list every photo of the listing exactly once. The first becomes the cover. */
export async function reorderListingPhotos(
  userId: string,
  listingId: string,
  order: string[],
): Promise<PhotoResult> {
  const loaded = await loadEditable(userId, listingId);
  if (!loaded.ok) return loaded;
  const ids = new Set(loaded.row.photos.map((p) => p.id));
  if (order.length !== ids.size || !order.every((id) => ids.has(id))) {
    return { ok: false, error: { code: "bad-order" } };
  }
  const applied = await getDb().$transaction(async (tx) => {
    await lockListing(tx, listingId);
    const current = await tx.listingPhoto.findMany({ where: { listingId }, select: { id: true } });
    if (current.length !== order.length || !current.every((p) => order.includes(p.id))) {
      return false;
    }
    await writeOrder(tx, listingId, order);
    return true;
  });
  if (!applied) return { ok: false, error: { code: "bad-order" } };
  return { ok: true, listing: await fresh(listingId) };
}

/**
 * Image bytes for a viewer, or null (→ 404).
 * - The owner can always see their own listing's photos, whatever their state.
 * - Others only see APPROVED photos of an ACTIVE listing whose owner account is active.
 */
export async function readListingPhotoForViewer(viewerUserId: string, photoId: string) {
  if (!isUuid(photoId)) return null;
  const photo = await getDb().listingPhoto.findUnique({
    where: { id: photoId },
    select: {
      storageKey: true,
      moderationStatus: true,
      listing: { select: { ownerUserId: true, status: true, owner: { select: { status: true } } } },
    },
  });
  if (!photo) return null;
  const isOwner = photo.listing.ownerUserId === viewerUserId;
  const visibleToOthers =
    photo.moderationStatus === "APPROVED" &&
    photo.listing.status === "ACTIVE" &&
    photo.listing.owner.status === "ACTIVE";
  if (!isOwner && !visibleToOthers) return null;
  const object = await getPhotoStorage().get(photo.storageKey);
  return object ? { ...object, isOwner } : null;
}
