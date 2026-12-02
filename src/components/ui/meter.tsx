import { cn } from "@/lib/cn";

export interface MeterProps {
  value: number;
  max?: number;
  /** Accessible name, e.g. "Profile completion". */
  label: string;
  /** Spoken value, e.g. "4 of 6 steps complete". */
  valueText?: string;
  /** "progressbar" for task progress, "meter" for a measurement such as a score. */
  role?: "progressbar" | "meter";
  tone?: "primary" | "coral";
  className?: string;
}

export function Meter({
  value,
  max = 100,
  label,
  valueText,
  role = "progressbar",
  tone = "primary",
  className,
}: MeterProps) {
  const percent = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      role={role}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-sunken", className)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500",
          tone === "primary" ? "bg-primary-500" : "bg-coral-500",
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
