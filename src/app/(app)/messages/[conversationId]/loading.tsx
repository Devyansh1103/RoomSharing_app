import { Skeleton } from "@/components/feedback/states";

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading the conversation"
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
        <Skeleton className="size-10 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-3 w-1/4" />
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 px-4 py-6">
        <Skeleton className="h-9 w-1/2 self-start rounded-2xl" />
        <Skeleton className="h-9 w-2/5 self-end rounded-2xl" />
        <Skeleton className="h-14 w-3/5 self-start rounded-2xl" />
      </div>
    </div>
  );
}
