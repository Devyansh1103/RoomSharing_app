import type { ReactNode } from "react";
import { Skeleton } from "@/components/feedback/states";

/** Card used by the sign-in and sign-up pages. */
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface p-5 shadow-sm sm:p-8">
      <h1 className="font-display text-title font-semibold text-ink">{title}</h1>
      <p className="mt-2 text-body-sm text-ink-muted">{description}</p>
      <div className="mt-6">{children}</div>
    </div>
  );
}

/** Placeholder while the page checks for an existing session (streams in quickly). */
export function AuthFormSkeleton({ fields = 2 }: { fields?: number }) {
  return (
    <div className="flex flex-col gap-5" aria-hidden="true">
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-11 w-full" />
        </div>
      ))}
      <Skeleton className="h-12 w-full" />
    </div>
  );
}
