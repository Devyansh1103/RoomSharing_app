import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const tones = {
  default: "border-line bg-surface",
  sage: "border-sage-200 bg-sage-50",
  coral: "border-coral-200 bg-coral-50",
} as const;

export interface CardProps extends ComponentProps<"div"> {
  tone?: keyof typeof tones;
}

/** The standard raised surface. Use sparingly — plain sections are often enough. */
export function Card({ tone = "default", className, ...props }: CardProps) {
  return <div className={cn("rounded-xl border shadow-xs", tones[tone], className)} {...props} />;
}
