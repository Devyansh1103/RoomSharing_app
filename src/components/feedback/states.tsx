import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/* -------------------------------- EmptyState ------------------------------- */

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  action?: ReactNode;
  /** "inline" sits inside a card/section; "page" fills a larger area. */
  size?: "inline" | "page";
  headingLevel?: "h2" | "h3";
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  size = "inline",
  headingLevel: Heading = "h3",
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center text-center",
        size === "page"
          ? "px-6 py-16"
          : "rounded-xl border border-dashed border-line-strong px-5 py-10",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="mb-4 inline-flex size-12 items-center justify-center rounded-full bg-primary-50 text-primary-700 [&_svg]:size-6"
      >
        {icon}
      </span>
      <Heading className="text-subheading font-semibold text-ink">{title}</Heading>
      <div className="mt-1.5 max-w-sm text-body-sm text-ink-muted">{description}</div>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/* ------------------------------- LoadingState ------------------------------ */

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-surface-sunken", className)}
    />
  );
}

export interface LoadingStateProps {
  label?: string;
  /** Number of placeholder cards to show. */
  cards?: number;
  className?: string;
}

export function LoadingState({ label = "Loading", cards = 3, className }: LoadingStateProps) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{label}…</span>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: cards }, (_, index) => (
          <div key={index} className="rounded-xl border border-line bg-surface p-4">
            <Skeleton className="aspect-[4/3] w-full rounded-lg" />
            <Skeleton className="mt-4 h-4 w-2/3" />
            <Skeleton className="mt-2 h-3 w-1/2" />
            <Skeleton className="mt-4 h-8 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------- ErrorState ------------------------------- */

export interface ErrorStateProps {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function ErrorState({
  title = "Something went wrong",
  description = "This section couldn't be shown. Try again in a moment.",
  action,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center rounded-xl border border-danger-200 bg-danger-50 px-5 py-10 text-center",
        className,
      )}
    >
      <AlertTriangle aria-hidden="true" className="mb-3 size-8 text-danger-600" />
      <h2 className="text-subheading font-semibold text-danger-700">{title}</h2>
      <div className="mt-1.5 max-w-sm text-body-sm text-ink-muted">{description}</div>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
