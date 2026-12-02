import Image from "next/image";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";
import { portraitTone } from "@/lib/tones";

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const sizes: Record<AvatarSize, string> = {
  xs: "size-6 text-micro",
  sm: "size-8 text-micro",
  md: "size-10 text-label",
  lg: "size-14 text-subheading",
  xl: "size-24 text-title",
};

export interface AvatarProps {
  name: string;
  tone?: number;
  size?: AvatarSize;
  /**
   * Profile photo URL (served by the app's access-checked photo route). The initials stay
   * underneath, so a photo that fails to load degrades to the initials avatar.
   */
  src?: string | null;
  /**
   * When the name is already shown next to the avatar, keep it decorative (default) so screen
   * readers don't announce the name twice.
   */
  decorative?: boolean;
  className?: string;
}

/** Initials avatar, with an optional photo on top. */
export function Avatar({
  name,
  tone = 0,
  size = "md",
  src,
  decorative = true,
  className,
}: AvatarProps) {
  const palette = portraitTone(tone);
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative ? true : undefined}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold select-none",
        palette.bg,
        palette.fg,
        sizes[size],
        className,
      )}
    >
      {initials(name)}
      {src && (
        <Image
          src={src}
          alt=""
          width={96}
          height={96}
          // Served by an authenticated route: the optimizer would fetch without cookies.
          unoptimized
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  );
}
