import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Shared input surface styles so every form control looks and behaves the same. */
export const controlStyles =
  "w-full rounded-lg border border-line-strong bg-surface px-3.5 text-body-sm text-ink " +
  "placeholder:text-ink-subtle transition-colors " +
  "hover:border-ink-subtle focus-visible:border-primary-600 focus-visible:outline-2 focus-visible:outline-offset-0 " +
  "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted " +
  "aria-invalid:border-danger-600";

export interface FieldProps {
  id: string;
  label: string;
  /** Visually hide the label (it stays available to assistive technology). */
  hideLabel?: boolean;
  helper?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Label + control + helper/error text. The control must receive `id`, and should set
 * `aria-describedby={describedBy(id, …)}` so helper and error text are announced.
 */
export function Field({
  id,
  label,
  hideLabel,
  helper,
  error,
  optional,
  className,
  children,
}: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className={cn("text-label font-semibold text-ink", hideLabel && "sr-only")}
      >
        {label}
        {optional && <span className="font-normal text-ink-muted"> (optional)</span>}
      </label>
      {children}
      {helper && !error && (
        <p id={`${id}-helper`} className="text-caption text-ink-muted">
          {helper}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-caption font-medium text-danger-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function describedBy(id: string, opts: { helper?: unknown; error?: unknown }) {
  if (opts.error) return `${id}-error`;
  if (opts.helper) return `${id}-helper`;
  return undefined;
}
