"use client";

import { ImageOff } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/cn";

/**
 * A listing photo, or a neutral "no photo" panel when there is none or it fails to load.
 * Photos are served by an authenticated route, so the image optimizer is bypassed (it
 * would fetch without the viewer's cookies).
 */
export function ListingImage({
  src,
  alt,
  className,
  sizes = "(min-width: 768px) 24rem, 100vw",
  priority,
}: {
  src: string | null;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-1 bg-surface-sunken text-caption text-ink-muted",
          className,
        )}
      >
        <ImageOff aria-hidden="true" className="size-6 text-ink-subtle" />
        <span>{src ? "Photo unavailable" : "No photo yet"}</span>
      </div>
    );
  }
  return (
    <div className={cn("relative overflow-hidden bg-surface-sunken", className)}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        unoptimized
        priority={priority}
        className="object-cover"
        onError={() => setFailedSrc(src)}
      />
    </div>
  );
}
