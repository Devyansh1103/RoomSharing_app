"use client";

import {
  ArrowLeft,
  ArrowRight,
  Clock,
  ImagePlus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form-controls";
import { Meter } from "@/components/ui/meter";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteJson, patchJson, uploadFile } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { Spinner } from "@/features/auth/spinner";
import { checkPhotoFile } from "@/features/profile/components/photo-picker";
import { LISTING_PHOTO_LIMITS, PHOTO_CATEGORIES } from "@/lib/listings/catalog";
import type { OwnerListing, OwnerListingPhoto } from "@/lib/listings/types";
import { photoCategoryLabel } from "@/lib/listings/values";
import { ListingImage } from "@/components/product/listing-image";

const MAX_MB = LISTING_PHOTO_LIMITS.maxUploadBytes / (1024 * 1024);
const SHAPE_MESSAGE = "This image is too long and narrow. Use a regular photo of the space.";

const moderationBadge: Record<OwnerListingPhoto["moderationStatus"], ReactNode> = {
  PENDING: (
    <Badge tone="warning" icon={<Clock />}>
      Waiting for review
    </Badge>
  ),
  APPROVED: (
    <Badge tone="success" icon={<ShieldCheck />}>
      Approved
    </Badge>
  ),
  REJECTED: (
    <Badge tone="danger" icon={<TriangleAlert />}>
      Not approved
    </Badge>
  ),
};

interface Upload {
  key: number;
  name: string;
  previewUrl: string;
  progress: number;
  error: string | null;
}

/**
 * Listing photos: add several at once (with progress), choose what each shows, reorder,
 * pick the cover (the first photo), replace and remove. Each change is saved immediately
 * through its own endpoint and the screen shows the server's answer — never an assumed one.
 */
export function ListingPhotos({
  listingId,
  photos,
  onListing,
  disabled,
}: {
  listingId: string;
  photos: OwnerListingPhoto[];
  onListing: (listing: OwnerListing) => void;
  disabled?: boolean;
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replacing = useRef<OwnerListingPhoto | null>(null);
  const nextKey = useRef(0);
  const [category, setCategory] = useState("BEDROOM");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<OwnerListingPhoto | null>(null);

  const uploading = uploads.some((u) => u.progress < 1 && !u.error);
  const locked = disabled || uploading || busy !== null;
  const room = LISTING_PHOTO_LIMITS.maxPhotos - photos.length;

  const patchUpload = (key: number, patch: Partial<Upload>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));

  async function uploadOne(file: File, chosen: string) {
    const key = (nextKey.current += 1);
    const previewUrl = URL.createObjectURL(file);
    setUploads((list) => [...list, { key, name: file.name, previewUrl, progress: 0, error: null }]);
    const problemText = await checkPhotoFile(file, LISTING_PHOTO_LIMITS, SHAPE_MESSAGE);
    if (problemText) {
      patchUpload(key, { error: problemText });
      return null;
    }
    const result = await uploadFile<{ listing: OwnerListing; photoId: string }>(
      `/api/listings/${listingId}/photos?category=${encodeURIComponent(chosen)}`,
      file,
      (fraction) => patchUpload(key, { progress: Math.min(fraction, 0.99) }),
    );
    if (!result.ok) {
      patchUpload(key, { error: result.message });
      return null;
    }
    onListing(result.data.listing);
    URL.revokeObjectURL(previewUrl);
    setUploads((list) => list.filter((u) => u.key !== key));
    return result.data;
  }

  async function addFiles(files: FileList | null) {
    // Copy first: the FileList is live and emptied when the input is reset.
    const chosen = Array.from(files ?? []);
    if (inputRef.current) inputRef.current.value = "";
    if (chosen.length === 0) return;
    setProblem(null);
    const accepted = chosen.slice(0, Math.max(room, 0));
    if (accepted.length < chosen.length) {
      setProblem(
        `A listing can have up to ${LISTING_PHOTO_LIMITS.maxPhotos} photos, so ${chosen.length - accepted.length} of the files you chose weren't added.`,
      );
    }
    let added = 0;
    for (const file of accepted) {
      if (await uploadOne(file, category)) added += 1;
    }
    if (added > 0) {
      toast({
        title: added === 1 ? "Photo added" : `${added} photos added`,
        description: "Members see photos once they've been reviewed.",
        tone: "success",
      });
    }
  }

  function dismissUpload(key: number) {
    setUploads((list) => {
      const item = list.find((u) => u.key === key);
      if (item) URL.revokeObjectURL(item.previewUrl);
      return list.filter((u) => u.key !== key);
    });
  }

  async function run<T extends { listing: OwnerListing }>(
    id: string,
    request: () => Promise<{ ok: true; data: T } | { ok: false; message: string; body?: unknown }>,
  ) {
    setBusy(id);
    setProblem(null);
    const result = await request();
    setBusy(null);
    if (!result.ok) {
      setProblem(result.message);
      return null;
    }
    onListing(result.data.listing);
    return result.data;
  }

  const reorder = (order: string[], id: string) =>
    run(id, () =>
      patchJson<{ listing: OwnerListing }>(`/api/listings/${listingId}/photos`, { order }),
    );

  function move(photo: OwnerListingPhoto, to: number) {
    const order = photos.map((p) => p.id).filter((id) => id !== photo.id);
    order.splice(to, 0, photo.id);
    void reorder(order, photo.id).then((done) => {
      if (done && to === 0) toast({ title: "Cover photo changed", tone: "success" });
    });
  }

  async function replace(file: File | undefined) {
    if (replaceRef.current) replaceRef.current.value = "";
    const old = replacing.current;
    replacing.current = null;
    if (!file || !old) return;
    if (room < 1) {
      setProblem(
        `You already have ${LISTING_PHOTO_LIMITS.maxPhotos} photos. Remove one first, then add the new photo.`,
      );
      return;
    }
    setProblem(null);
    const added = await uploadOne(file, old.category);
    if (!added) return;
    // Put the new photo where the old one was, then remove the old one.
    const order = added.listing.photos.map((p) => p.id).filter((id) => id !== added.photoId);
    order.splice(order.indexOf(old.id), 0, added.photoId);
    const reordered = await reorder(order, added.photoId);
    if (!reordered) return;
    const removed = await run(old.id, () =>
      deleteJson<{ listing: OwnerListing }>(`/api/listings/${listingId}/photos/${old.id}`),
    );
    if (removed) toast({ title: "Photo replaced", tone: "success" });
  }

  async function remove(photo: OwnerListingPhoto) {
    setConfirmRemove(null);
    const done = await run(photo.id, () =>
      deleteJson<{ listing: OwnerListing }>(`/api/listings/${listingId}/photos/${photo.id}`),
    );
    if (done) toast({ title: "Photo removed", tone: "success" });
  }

  return (
    <div data-field="photos" className="flex flex-col gap-5">
      <p className="text-body-sm text-ink-muted">
        Up to {LISTING_PHOTO_LIMITS.maxPhotos} photos — JPEG, PNG or WebP, each up to {MAX_MB} MB
        and at least {LISTING_PHOTO_LIMITS.minDimension}×{LISTING_PHOTO_LIMITS.minDimension} pixels.
        We remove location and camera details from every file. Photos are reviewed before members
        can see them.
      </p>

      <div className="flex flex-col gap-3 rounded-xl border border-dashed border-line-strong p-4 sm:flex-row sm:items-end">
        <label className="flex flex-col gap-1.5 text-label font-semibold text-ink">
          New photos show
          <Select
            value={category}
            disabled={locked}
            onChange={(event) => setCategory(event.target.value)}
            options={PHOTO_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
            className="sm:w-48"
          />
        </label>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={LISTING_PHOTO_LIMITS.acceptedTypes.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose photos to upload"
          onChange={(event) => void addFiles(event.target.files)}
        />
        <input
          ref={replaceRef}
          type="file"
          accept={LISTING_PHOTO_LIMITS.acceptedTypes.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => void replace(event.target.files?.[0])}
        />
        <Button
          variant="secondary"
          disabled={locked || room < 1}
          onClick={() => inputRef.current?.click()}
          leadingIcon={
            uploading ? <Spinner /> : <ImagePlus aria-hidden="true" className="size-4" />
          }
        >
          {uploading ? "Uploading…" : "Add photos"}
        </Button>
        <p className="text-caption text-ink-muted sm:ml-auto" aria-live="polite">
          {photos.length} of {LISTING_PHOTO_LIMITS.maxPhotos} photos
        </p>
      </div>

      {problem && <FormAlert tone="error">{problem}</FormAlert>}

      {uploads.length > 0 && (
        <ul aria-label="Uploads" className="flex flex-col gap-2">
          {uploads.map((upload) => (
            <li
              key={upload.key}
              className="flex items-center gap-3 rounded-lg border border-line bg-surface p-2"
            >
              {/* A local preview of the chosen file (object URL); never sent anywhere. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={upload.previewUrl} alt="" className="size-14 rounded-md object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-sm text-ink">{upload.name}</p>
                {upload.error ? (
                  <p role="alert" className="text-caption font-medium text-danger-700">
                    {upload.error}
                  </p>
                ) : (
                  <Meter
                    value={Math.round(upload.progress * 100)}
                    label={`Uploading ${upload.name}`}
                    valueText={`${Math.round(upload.progress * 100)}%`}
                    className="mt-1.5"
                  />
                )}
              </div>
              {upload.error && (
                <Button variant="ghost" size="sm" onClick={() => dismissUpload(upload.key)}>
                  Dismiss
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {photos.length === 0 && uploads.length === 0 ? (
        <p className="rounded-xl bg-surface-muted p-4 text-body-sm text-ink-muted">
          No photos yet. Add at least one to submit the listing — clear photos of the room and the
          shared spaces work best.
        </p>
      ) : (
        <ol aria-label="Photos, in order" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {photos.map((photo, index) => {
            const label = `Photo ${index + 1}, ${photoCategoryLabel(photo.category)}`;
            return (
              <li
                key={photo.id}
                data-photo-id={photo.id}
                className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3"
              >
                <div className="relative">
                  <ListingImage
                    src={photo.url}
                    alt={label}
                    sizes="(min-width: 640px) 20rem, 100vw"
                    className="aspect-[4/3] w-full rounded-lg"
                  />
                  {index === 0 && (
                    <span className="absolute top-2 left-2">
                      <Badge tone="primary" icon={<Star />}>
                        Cover
                      </Badge>
                    </span>
                  )}
                  {busy === photo.id && (
                    <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-surface/70">
                      <Spinner />
                      <span className="sr-only">Saving…</span>
                    </span>
                  )}
                </div>
                <div>{moderationBadge[photo.moderationStatus]}</div>
                <label className="flex flex-col gap-1.5 text-caption text-ink-muted">
                  What it shows
                  <Select
                    value={photo.category}
                    disabled={locked}
                    aria-label={`What photo ${index + 1} shows`}
                    onChange={(event) => {
                      const value = event.target.value;
                      void run(photo.id, () =>
                        patchJson<{ listing: OwnerListing }>(
                          `/api/listings/${listingId}/photos/${photo.id}`,
                          { category: value },
                        ),
                      );
                    }}
                    options={PHOTO_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {index > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={locked}
                      onClick={() => move(photo, 0)}
                      leadingIcon={<Star aria-hidden="true" className="size-4" />}
                    >
                      Make cover<span className="sr-only"> ({label})</span>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked || index === 0}
                    onClick={() => move(photo, index - 1)}
                    aria-label={`Move ${label} earlier`}
                    leadingIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
                  >
                    Earlier
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked || index === photos.length - 1}
                    onClick={() => move(photo, index + 1)}
                    aria-label={`Move ${label} later`}
                    leadingIcon={<ArrowRight aria-hidden="true" className="size-4" />}
                  >
                    Later
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked}
                    onClick={() => {
                      replacing.current = photo;
                      replaceRef.current?.click();
                    }}
                    aria-label={`Replace ${label}`}
                    leadingIcon={<RefreshCw aria-hidden="true" className="size-4" />}
                  >
                    Replace
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked}
                    onClick={() => setConfirmRemove(photo)}
                    aria-label={`Remove ${label}`}
                    leadingIcon={<Trash2 aria-hidden="true" className="size-4" />}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <Modal
        open={confirmRemove !== null}
        onClose={() => setConfirmRemove(null)}
        title="Remove this photo?"
        description="The file is deleted from our storage."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmRemove(null)}>
              Keep photo
            </Button>
            <Button variant="danger" onClick={() => confirmRemove && void remove(confirmRemove)}>
              Remove photo
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-ink-muted">
          {confirmRemove && photos[0]?.id === confirmRemove.id && photos.length > 1
            ? "This is the cover photo. The next photo becomes the cover."
            : "You can add photos again any time."}
        </p>
      </Modal>
    </div>
  );
}
