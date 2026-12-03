"use client";

import { ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ProfilePortrait } from "@/components/product/profile-portrait";
import { Button } from "@/components/ui/button";
import { PHOTO_LIMITS } from "@/lib/profile/catalog";
import { FormAlert } from "@/features/auth/form-alert";

/**
 * Client-side checks before upload, for fast feedback only. The server re-checks
 * everything from the actual bytes (type, size, dimensions) and re-encodes the image.
 */
export async function checkPhotoFile(
  file: File,
  limits: {
    acceptedTypes: readonly string[];
    maxUploadBytes: number;
    minDimension: number;
  } = PHOTO_LIMITS,
  shapeMessage = "This image is too long and narrow for a profile photo.",
): Promise<string | null> {
  if (!limits.acceptedTypes.includes(file.type)) {
    return "Use a JPEG, PNG or WebP image.";
  }
  if (file.size > limits.maxUploadBytes) {
    return `Choose an image smaller than ${limits.maxUploadBytes / (1024 * 1024)} MB.`;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    if (width < limits.minDimension || height < limits.minDimension) {
      return `Use an image at least ${limits.minDimension}×${limits.minDimension} pixels.`;
    }
    if (Math.max(width, height) / Math.min(width, height) > 3) {
      return shapeMessage;
    }
  } catch {
    return "This image couldn't be read. Try another file.";
  }
  return null;
}

/** Object URL for a local file, revoked when it changes or the component unmounts. */
export function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const next = URL.createObjectURL(file);
    // Publishing an object URL for an external resource (the File) is the effect's job.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(next);
    return () => {
      URL.revokeObjectURL(next);
      setUrl(null);
    };
  }, [file]);
  return url;
}

export interface PhotoPickerProps {
  /** Photo currently shown (a saved photo URL, or a local preview URL). */
  previewUrl: string | null;
  onSelect: (file: File) => void;
  onRemove?: () => void;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  error?: string | null;
  /** Extra line under the photo, e.g. moderation status. */
  status?: ReactNode;
  tone?: number;
}

/** Select / preview / replace / remove UI. Uploading is up to the caller. */
export function PhotoPicker({
  previewUrl,
  onSelect,
  onRemove,
  busy,
  busyLabel = "Uploading…",
  disabled,
  error,
  status,
  tone = 0,
}: PhotoPickerProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    setChecking(true);
    const problem = await checkPhotoFile(file);
    setChecking(false);
    setLocalError(problem);
    if (!problem) onSelect(file);
  }

  const shownError = localError ?? error ?? null;
  const working = busy || checking || disabled;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <ProfilePortrait
        src={previewUrl}
        tone={tone}
        sizes="160px"
        className="aspect-square w-40 shrink-0 rounded-xl border border-line"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className="text-body-sm text-ink-muted">
          JPEG, PNG or WebP, up to {PHOTO_LIMITS.maxUploadBytes / (1024 * 1024)} MB and at least{" "}
          {PHOTO_LIMITS.minDimension}×{PHOTO_LIMITS.minDimension} pixels. We remove location and
          camera details from the file before saving it.
        </p>
        {status}
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={PHOTO_LIMITS.acceptedTypes.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => void handleFiles(event.target.files)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={working}
            onClick={() => inputRef.current?.click()}
            leadingIcon={
              previewUrl ? (
                <RefreshCw aria-hidden="true" className="size-4" />
              ) : (
                <ImagePlus aria-hidden="true" className="size-4" />
              )
            }
          >
            {checking
              ? "Checking…"
              : busy
                ? busyLabel
                : previewUrl
                  ? "Replace photo"
                  : "Choose a photo"}
          </Button>
          {previewUrl && onRemove && (
            <Button
              variant="ghost"
              disabled={working}
              onClick={onRemove}
              leadingIcon={<Trash2 aria-hidden="true" className="size-4" />}
            >
              Remove photo
            </Button>
          )}
        </div>
        {shownError && <FormAlert tone="error">{shownError}</FormAlert>}
      </div>
    </div>
  );
}
