import { Skeleton } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";

export default function Loading() {
  return (
    <PageContainer>
      <div role="status" aria-live="polite">
        <span className="sr-only">Loading match…</span>
        <Skeleton className="h-5 w-32" />
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <Skeleton className="aspect-[4/5] w-full rounded-xl" />
          <div className="flex flex-col gap-4">
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
