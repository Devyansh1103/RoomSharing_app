import { brand } from "@/config/brand";
import { cn } from "@/lib/cn";

/** Placeholder mark: a home outline holding two people. Final branding is an open decision. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="9" className="fill-primary-600" />
      <path
        d="M7.5 15.2 16 8.5l8.5 6.7v8.3a1.5 1.5 0 0 1-1.5 1.5H9a1.5 1.5 0 0 1-1.5-1.5z"
        fill="none"
        stroke="white"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="13" cy="17" r="2" className="fill-coral-300" />
      <circle cx="19" cy="17" r="2" fill="white" />
      <path
        d="M10.4 22.6c.5-1.5 1.5-2.3 2.6-2.3s2.1.8 2.6 2.3M16.4 22.6c.5-1.5 1.5-2.3 2.6-2.3s2.1.8 2.6 2.3"
        fill="none"
        stroke="white"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface LogoProps {
  className?: string;
  compact?: boolean;
  /** Extra classes for the wordmark, e.g. to hide it on very narrow screens. */
  wordmarkClassName?: string;
}

export function Logo({ className, compact, wordmarkClassName }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span
        className={cn(
          "font-display font-semibold text-ink",
          compact ? "text-subheading" : "text-heading",
          wordmarkClassName,
        )}
      >
        {brand.name}
      </span>
    </span>
  );
}
