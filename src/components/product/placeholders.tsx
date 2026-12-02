import { cn } from "@/lib/cn";
import { portraitTone } from "@/lib/tones";
import type { RoomIllustrationVariant } from "@/types/domain";

/*
 * Illustrated stand-ins for photos. Real, moderated images (TRD §12) replace these later.
 * They are decorative: cards always carry the person's name / listing title as text.
 */

export function PortraitPlaceholder({ tone, className }: { tone: number; className?: string }) {
  const palette = portraitTone(tone);
  return (
    <div aria-hidden="true" className={cn("relative overflow-hidden", palette.bg, className)}>
      <svg
        viewBox="0 0 200 160"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 size-full"
      >
        <circle cx="160" cy="28" r="46" className={palette.soft} opacity="0.7" />
        <circle cx="26" cy="130" r="34" className={palette.soft} opacity="0.6" />
        <circle cx="100" cy="72" r="27" className={palette.fill} />
        <path d="M46 160c0-34 24-56 54-56s54 22 54 56z" className={palette.fill} />
      </svg>
    </div>
  );
}

const roomPalettes: Record<
  RoomIllustrationVariant,
  { wall: string; floor: string; accent: string; soft: string }
> = {
  bedroom: {
    wall: "fill-primary-50",
    floor: "fill-sage-200",
    accent: "fill-coral-300",
    soft: "fill-primary-200",
  },
  living: {
    wall: "fill-coral-50",
    floor: "fill-sage-100",
    accent: "fill-primary-400",
    soft: "fill-coral-200",
  },
  studio: {
    wall: "fill-sage-50",
    floor: "fill-surface-sunken",
    accent: "fill-coral-400",
    soft: "fill-sage-300",
  },
  balcony: {
    wall: "fill-info-50",
    floor: "fill-sage-200",
    accent: "fill-primary-500",
    soft: "fill-info-200",
  },
};

export function RoomIllustration({
  variant,
  className,
}: {
  variant: RoomIllustrationVariant;
  className?: string;
}) {
  const p = roomPalettes[variant];
  return (
    <div aria-hidden="true" className={cn("relative overflow-hidden", className)}>
      <svg
        viewBox="0 0 320 200"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 size-full"
      >
        <rect width="320" height="200" className={p.wall} />
        <rect y="150" width="320" height="50" className={p.floor} />
        {/* window */}
        <rect x="196" y="30" width="84" height="74" rx="6" className="fill-white" />
        <rect
          x="196"
          y="30"
          width="84"
          height="74"
          rx="6"
          fill="none"
          strokeWidth="4"
          className="stroke-line-strong"
        />
        <path d="M238 30v74M196 67h84" strokeWidth="3" className="stroke-line-strong" />
        <circle cx="262" cy="50" r="9" className={p.soft} />
        {variant === "bedroom" && (
          <>
            <rect x="34" y="108" width="140" height="44" rx="8" className={p.soft} />
            <rect x="34" y="86" width="14" height="66" rx="4" className={p.accent} />
            <rect x="56" y="98" width="40" height="18" rx="6" className="fill-white" />
            <rect
              x="96"
              y="112"
              width="78"
              height="14"
              rx="4"
              className={p.accent}
              opacity="0.55"
            />
          </>
        )}
        {variant === "living" && (
          <>
            <rect x="30" y="104" width="150" height="36" rx="12" className={p.accent} />
            <rect
              x="30"
              y="90"
              width="150"
              height="26"
              rx="10"
              className={p.accent}
              opacity="0.75"
            />
            <rect x="40" y="140" width="8" height="12" className="fill-ink-subtle" />
            <rect x="162" y="140" width="8" height="12" className="fill-ink-subtle" />
            <path d="M286 152V96" strokeWidth="3" className="stroke-ink-subtle" />
            <path d="M272 96h28l-6-18h-16z" className={p.soft} />
          </>
        )}
        {variant === "studio" && (
          <>
            <rect x="28" y="96" width="96" height="56" rx="4" className="fill-white" />
            <rect x="28" y="96" width="96" height="10" rx="3" className={p.accent} />
            <rect x="40" y="114" width="30" height="30" rx="3" className={p.soft} />
            <rect x="80" y="114" width="30" height="30" rx="3" className={p.soft} />
            <rect
              x="138"
              y="118"
              width="48"
              height="34"
              rx="6"
              className={p.accent}
              opacity="0.6"
            />
            <rect x="40" y="46" width="70" height="26" rx="4" className={p.soft} />
          </>
        )}
        {variant === "balcony" && (
          <>
            <path
              d="M24 150V112M48 150V112M72 150V112M96 150V112M120 150V112M144 150V112M168 150V112"
              strokeWidth="4"
              className="stroke-line-strong"
            />
            <rect x="16" y="104" width="160" height="8" rx="3" className="fill-line-strong" />
            <circle cx="62" cy="86" r="18" className={p.accent} opacity="0.8" />
            <circle cx="84" cy="76" r="14" className={p.accent} opacity="0.6" />
            <rect x="58" y="92" width="22" height="14" rx="3" className="fill-coral-300" />
          </>
        )}
      </svg>
    </div>
  );
}
