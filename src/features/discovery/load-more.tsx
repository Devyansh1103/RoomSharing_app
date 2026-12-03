"use client";

import { Button } from "@/components/ui/button";
import { pluralize } from "@/lib/format";

/** "Show more" for keyset-paginated lists, with loading and retryable error states. */
export function LoadMore({
  hasMore,
  loading,
  error,
  onLoadMore,
  shown,
  noun,
}: {
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  onLoadMore: () => void;
  shown: number;
  noun: string;
}) {
  return (
    <div className="mt-6 flex flex-col items-center gap-2 text-center">
      <p className="text-caption text-ink-muted" aria-live="polite">
        Showing {pluralize(shown, noun)}
        {!hasMore && shown > 0 ? " — that's everything for now" : ""}
      </p>
      {error && (
        <p role="alert" className="text-body-sm font-medium text-danger-700">
          {error}
        </p>
      )}
      {hasMore && (
        <Button variant="secondary" onClick={onLoadMore} disabled={loading}>
          {loading ? "Loading…" : error ? "Try again" : "Show more"}
        </Button>
      )}
    </div>
  );
}
