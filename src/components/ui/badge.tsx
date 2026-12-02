import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone =
  "neutral" | "primary" | "sage" | "coral" | "success" | "warning" | "danger" | "info";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-surface-muted text-ink-muted border-line",
  primary: "bg-primary-50 text-primary-800 border-primary-200",
  sage: "bg-sage-50 text-sage-700 border-sage-200",
  coral: "bg-coral-50 text-coral-700 border-coral-200",
  success: "bg-success-50 text-success-700 border-success-200",
  warning: "bg-warning-50 text-warning-700 border-warning-200",
  danger: "bg-danger-50 text-danger-700 border-danger-200",
  info: "bg-info-50 text-info-700 border-info-200",
};

export interface BadgeProps {
  tone?: BadgeTone;
  size?: "sm" | "md";
  /** Pair colour with an icon or text so status is never conveyed by colour alone. */
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Badge({ tone = "neutral", size = "sm", icon, className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border font-semibold whitespace-nowrap",
        size === "sm"
          ? "h-6 px-2 text-micro [&_svg]:size-3.5"
          : "h-7 px-2.5 text-caption [&_svg]:size-4",
        tones[tone],
        className,
      )}
    >
      {icon && (
        <span aria-hidden="true" className="contents">
          {icon}
        </span>
      )}
      <span className="truncate">{children}</span>
    </span>
  );
}
