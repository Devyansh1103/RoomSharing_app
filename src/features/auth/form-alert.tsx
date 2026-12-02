"use client";

import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

const tones = {
  error: { box: "border-danger-200 bg-danger-50 text-danger-700", Icon: AlertCircle },
  info: { box: "border-info-200 bg-info-50 text-info-700", Icon: Info },
  success: { box: "border-success-200 bg-success-50 text-success-700", Icon: CheckCircle2 },
} as const;

/**
 * Form-level message. Errors use role="alert" so they are announced immediately; the
 * element is focusable so the form can move focus to it after a failed submit.
 */
export function FormAlert({
  tone,
  children,
  className,
  ref,
}: {
  tone: keyof typeof tones;
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}) {
  const { box, Icon } = tones[tone];
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-body-sm outline-none",
        box,
        className,
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
