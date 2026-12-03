import { Skeleton } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";

/** Route-level loading UI for discovery pages: the page frame with card-shaped placeholders. */
export function DiscoverySkeleton({ variant, label }: { variant: "deck" | "grid"; label: string }) {
  return (
    <PageContainer>
      <div role="status" aria-live="polite">
        <span className="sr-only">{label}…</span>
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
        <div className="mt-6 flex gap-3">
          <Skeleton className="h-11 w-28" />
          <Skeleton className="ml-auto h-11 w-48" />
        </div>
        {variant === "deck" ? (
          <div className="mt-6 max-w-md">
            <CardSkeleton tall />
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        )}
      </div>
    </PageContainer>
  );
}

function CardSkeleton({ tall }: { tall?: boolean }) {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-xl border border-line bg-surface">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="p-4">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-2 h-4 w-1/2" />
        <Skeleton className="mt-4 h-4 w-full" />
        <Skeleton className="mt-2 h-4 w-5/6" />
        <Skeleton className={tall ? "mt-6 h-12 w-full" : "mt-4 h-10 w-full"} />
      </div>
    </div>
  );
}
