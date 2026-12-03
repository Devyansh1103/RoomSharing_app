import { Skeleton } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";

/** Route-level loading UI for the inquiry pages. */
export function InquiriesSkeleton({
  label,
  variant,
}: {
  label: string;
  variant: "list" | "detail";
}) {
  return (
    <PageContainer>
      <div role="status" aria-live="polite">
        <span className="sr-only">{label}…</span>
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
        {variant === "list" ? (
          <>
            <Skeleton className="mt-6 h-11 w-56" />
            <div className="mt-6 flex flex-col gap-4" aria-hidden="true">
              {Array.from({ length: 3 }, (_, i) => (
                <div
                  key={i}
                  className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 sm:flex-row"
                >
                  <Skeleton className="aspect-[16/10] w-full sm:h-28 sm:w-40" />
                  <div className="flex-1">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="mt-2 h-4 w-1/2" />
                    <Skeleton className="mt-4 h-4 w-full" />
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div
            className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
            aria-hidden="true"
          >
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        )}
      </div>
    </PageContainer>
  );
}
