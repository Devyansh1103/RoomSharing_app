import { Skeleton } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";

export default function Loading() {
  return (
    <PageContainer width="narrow">
      <div role="status" aria-live="polite">
        <span className="sr-only">Loading your notifications…</span>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full" />
        <div className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-start gap-3 px-4 py-3.5">
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <div className="flex-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="mt-2 h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </PageContainer>
  );
}
