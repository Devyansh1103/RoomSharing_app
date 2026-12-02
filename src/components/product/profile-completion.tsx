import { CircleCheck, Circle } from "lucide-react";
import { Meter } from "@/components/ui/meter";
import { cn } from "@/lib/cn";
import type { ProfileCompletionStep } from "@/types/domain";

export interface ProfileCompletionProps {
  steps: ProfileCompletionStep[];
  /** Show the step checklist, not only the bar. */
  showSteps?: boolean;
  /** Use one column in narrow containers such as sidebars. */
  singleColumn?: boolean;
  className?: string;
}

export function ProfileCompletion({
  steps,
  showSteps = true,
  singleColumn,
  className,
}: ProfileCompletionProps) {
  const done = steps.filter((step) => step.done).length;
  const percent = Math.round((done / steps.length) * 100);
  return (
    <div className={className}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-label font-semibold text-ink">Profile {percent}% complete</span>
        <span className="text-caption text-ink-muted">
          {done} of {steps.length} steps
        </span>
      </div>
      <Meter
        value={done}
        max={steps.length}
        label="Profile completion"
        valueText={`${done} of ${steps.length} steps complete`}
      />
      {showSteps && (
        <ul className={cn("mt-4 grid gap-2", !singleColumn && "sm:grid-cols-2")}>
          {steps.map((step) => (
            <li
              key={step.id}
              className={cn(
                "flex items-center gap-2 text-body-sm",
                step.done ? "text-ink-muted" : "text-ink",
              )}
            >
              {step.done ? (
                <CircleCheck aria-hidden="true" className="size-4.5 shrink-0 text-success-600" />
              ) : (
                <Circle aria-hidden="true" className="size-4.5 shrink-0 text-ink-subtle" />
              )}
              <span className={cn(step.done && "line-through decoration-line-strong")}>
                {step.label}
              </span>
              <span className="sr-only">{step.done ? "(done)" : "(to do)"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
