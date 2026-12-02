"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { PortraitPlaceholder } from "./placeholders";

/**
 * A person's photo, or the illustrated placeholder when there is none, it is not visible
 * to the viewer, or it fails to load. Decorative: the name is always shown as text nearby.
 */
export function ProfilePortrait({
  src,
  tone = 0,
  className,
  sizes = "(min-width: 768px) 24rem, 100vw",
}: {
  src?: string | null;
  tone?: number;
  className?: string;
  sizes?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) return <PortraitPlaceholder tone={tone} className={className} />;
  return (
    <div aria-hidden="true" className={cn("relative overflow-hidden bg-surface-sunken", className)}>
      <Image
        src={src}
        alt=""
        fill
        sizes={sizes}
        // Served by an authenticated route: the optimizer would fetch without cookies.
        unoptimized
        className="object-cover"
        onError={() => setFailedSrc(src)}
      />
    </div>
  );
}
