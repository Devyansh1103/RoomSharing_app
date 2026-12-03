"use client";

import { ArrowLeft, Bookmark, CircleOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader, ResponsiveGrid } from "@/components/layout/page";
import { listingCardFromPublic, PropertyListingCard } from "@/components/product/listing-card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { deleteJson, getJson } from "@/features/auth/api-client";
import { LoadMore } from "@/features/discovery/load-more";
import type { SavedListingEntry, SavedListingPage } from "@/lib/discovery/types";
import { formatDate } from "@/lib/format";

/**
 * The signed-in person's saved rooms, newest first (stored server-side, so they're the same
 * on every device). A saved listing that has gone offline stays here without its details, so
 * the person knows what happened and can remove it.
 */
export function SavedRooms({ initial }: { initial: SavedListingPage }) {
  const toast = useToast();
  const [entries, setEntries] = useState<SavedListingEntry[]>(initial.saved);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());

  const remove = async (listingId: string) => {
    if (removing.has(listingId)) return;
    setRemoving((s) => new Set(s).add(listingId));
    const result = await deleteJson(`/api/saved-listings/${listingId}`);
    setRemoving((s) => {
      const next = new Set(s);
      next.delete(listingId);
      return next;
    });
    if (!result.ok) {
      toast({ title: "Couldn't remove this listing", description: result.message });
      return;
    }
    setEntries((current) => current.filter((e) => e.listingId !== listingId));
    toast({ tone: "success", title: "Removed from saved" });
  };

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    const result = await getJson<SavedListingPage>(
      `/api/saved-listings?cursor=${encodeURIComponent(cursor)}`,
    );
    setLoadingMore(false);
    if (!result.ok) {
      setLoadError(result.message);
      return;
    }
    setEntries((current) => {
      const seen = new Set(current.map((e) => e.listingId));
      return [...current, ...result.data.saved.filter((e) => !seen.has(e.listingId))];
    });
    setCursor(result.data.nextCursor);
  };

  return (
    <PageContainer>
      <Link
        href="/discover/rooms"
        className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-700 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Back to rooms
      </Link>
      <PageHeader
        className="mt-3"
        title="Saved rooms"
        description="Rooms you've bookmarked. Saving doesn't contact anyone and isn't a match."
      />

      <div className="mt-6">
        {entries.length === 0 ? (
          <EmptyState
            icon={<Bookmark />}
            size="page"
            headingLevel="h2"
            title="No saved rooms yet"
            description="Use the bookmark on any room to keep it here."
            action={<ButtonLink href="/discover/rooms">Discover rooms</ButtonLink>}
          />
        ) : (
          <>
            <ResponsiveGrid>
              {entries.map((entry) =>
                entry.listing ? (
                  <PropertyListingCard
                    key={entry.listingId}
                    listing={listingCardFromPublic(entry.listing)}
                    saved
                    saveBusy={removing.has(entry.listingId)}
                    onToggleSave={() => remove(entry.listingId)}
                    detailsHref={`/discover/rooms/${entry.listingId}`}
                  />
                ) : (
                  <Card
                    key={entry.listingId}
                    data-listing-id={entry.listingId}
                    className="flex flex-col items-start gap-3 p-5"
                  >
                    <CircleOff aria-hidden="true" className="size-6 text-ink-subtle" />
                    <div>
                      <h2 className="text-subheading font-semibold text-ink">
                        No longer available
                      </h2>
                      <p className="mt-1 text-body-sm text-ink-muted">
                        You saved this room on {formatDate(entry.savedAt.slice(0, 10))}. It has been
                        paused or taken down, so its details aren&apos;t shown. If it&apos;s listed
                        again, it will reappear here.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={removing.has(entry.listingId)}
                      onClick={() => remove(entry.listingId)}
                    >
                      Remove from saved
                    </Button>
                  </Card>
                ),
              )}
            </ResponsiveGrid>
            <LoadMore
              hasMore={cursor !== null}
              loading={loadingMore}
              error={loadError}
              onLoadMore={loadMore}
              shown={entries.length}
              noun="saved room"
            />
          </>
        )}
      </div>
    </PageContainer>
  );
}
