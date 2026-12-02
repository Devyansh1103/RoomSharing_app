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
   * When the name is already shown next to the avatar, keep it decorative (default) so screen
   * readers don't announce the name twice.
   */
  decorative?: boolean;
  className?: string;
}

/**
 * Initials avatar. Profile photos are deferred until moderated media storage exists
 * (TRD §12); this component will accept an image source at that point.
 */
export function Avatar({ name, tone = 0, size = "md", decorative = true, className }: AvatarProps) {
  const palette = portraitTone(tone);
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative ? true : undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none",
        palette.bg,
        palette.fg,
        sizes[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
