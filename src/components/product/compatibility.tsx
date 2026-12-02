import { ArrowLeftRight, Check } from "lucide-react";
import { cn } from "@/lib/cn";
import type { CompatibilityEstimate } from "@/types/domain";

/*
 * Compatibility is advisory (PRD §6, KB §10): rounded, labelled as an estimate, explained,
 * and never framed as a guarantee. Scores are rounded to the nearest 5 to avoid false
 * precision — a proposed UI rule, see docs/decision-log.md.
 */

export function roundScore(score: number): number {
  return Math.round(score / 5) * 5;
}

export function compatibilityTier(score: number): {
  label: string;
  tone: "strong" | "good" | "mixed";
} {
  if (score >= 80) return { label: "Strong fit", tone: "strong" };
  if (score >= 65) return { label: "Good fit", tone: "good" };
  return { label: "Some differences", tone: "mixed" };
}

const ringTone = {
  strong: "stroke-coral-500",
  good: "stroke-coral-400",
  mixed: "stroke-sage-400",
} as const;

export interface CompatibilityRingProps {
  estimate: CompatibilityEstimate;
  size?: "sm" | "md";
  /** Show a light backing so the ring reads on top of imagery. */
  onImage?: boolean;
  className?: string;
}

export function CompatibilityRing({
  estimate,
  size = "md",
  onImage,
  className,
}: CompatibilityRingProps) {
  const score = roundScore(estimate.score);
  const tier = compatibilityTier(score);
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  return (
    <div
      role="img"
      aria-label={`Estimated fit about ${score}%: ${tier.label}${estimate.isSample ? " (sample value)" : ""}`}
      className={cn(
        "inline-flex items-center gap-2",
        onImage && "rounded-full bg-surface/95 py-1 pr-3 pl-1 shadow-sm",
        className,
      )}
    >
      <span className={cn("relative inline-flex", size === "sm" ? "size-10" : "size-12")}>
        <svg viewBox="0 0 48 48" aria-hidden="true" className="size-full -rotate-90">
          <circle
            cx="24"
            cy="24"
            r={radius}
            fill="none"
            strokeWidth="5"
            className="stroke-surface-sunken"
          />
          <circle
            cx="24"
            cy="24"
            r={radius}
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - score / 100)}
            className={ringTone[tier.tone]}
          />
        </svg>
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 flex items-center justify-center font-bold text-ink",
            size === "sm" ? "text-micro" : "text-caption",
          )}
        >
          {score}%
        </span>
      </span>
      <span aria-hidden="true" className="flex flex-col leading-tight">
        <span className="text-caption font-semibold text-ink">{tier.label}</span>
        <span className="text-micro text-ink-muted">
          {estimate.isSample ? "Sample estimate" : "Estimate"}
        </span>
      </span>
    </div>
  );
}

/** Explanations: what aligns and what is worth talking about (KB §10, PRD §9). */
export function CompatibilityBreakdown({
  estimate,
  className,
}: {
  estimate: CompatibilityEstimate;
  className?: string;
}) {
  return (
    <div className={cn("space-y-4", className)}>
      <CompatibilityRing estimate={estimate} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <h4 className="mb-2 text-label font-semibold text-ink">What lines up</h4>
          <ul className="space-y-1.5">
            {estimate.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2 text-body-sm text-ink">
                <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-600" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        {estimate.differences.length > 0 && (
          <div>
            <h4 className="mb-2 text-label font-semibold text-ink">Worth talking about</h4>
            <ul className="space-y-1.5">
              {estimate.differences.map((item) => (
                <li key={item} className="flex items-start gap-2 text-body-sm text-ink">
                  <ArrowLeftRight
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-warning-600"
                  />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <p className="text-caption text-ink-muted">
        How well your selected preferences align — an estimate, not a guarantee.
        {estimate.isSample &&
          " This preview uses hand-written sample values; nothing is calculated."}
      </p>
    </div>
  );
}
