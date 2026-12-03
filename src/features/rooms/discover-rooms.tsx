"use client";

import { Bookmark, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { PageContainer, PageHeader, ResponsiveGrid } from "@/components/layout/page";
import { listingCardFromPublic, PropertyListingCard } from "@/components/product/listing-card";
import { Button, ButtonLink } from "@/components/ui/button";
import { getJson } from "@/features/auth/api-client";
import {
  ActiveFilters,
  activeFilterCount,
  FilterButton,
  FilterModal,
  SortSelect,
  useDiscoveryNavigation,
} from "@/features/discovery/filters";
import { LoadMore } from "@/features/discovery/load-more";
import { cn } from "@/lib/cn";
import { LISTING_FILTERS, LISTING_SORTS, type ListingSort } from "@/lib/discovery/catalog";
import { toSearchParams, type FilterValues } from "@/lib/discovery/query";
import type { DiscoveryListing, ListingPage } from "@/lib/discovery/types";
import { useSaveListing } from "./use-save-listing";

export interface DiscoverRoomsProps {
  /** First page, loaded on the server with the same filters. Null when the URL was invalid. */
  initial: ListingPage | null;
  filters: FilterValues;
  sort: ListingSort;
  /** Set when the filters in the link couldn't be read. */
  invalidLink?: boolean;
}

/**
 * Room discovery: active listings from other members, filtered and sorted by the server.
 * Rooms are bookmarked (saved) — never "liked": a saved room isn't a roommate match. Asking
 * about a room (an inquiry, Phase 9) happens on the room's own page.
 */
export function DiscoverRooms({ initial, filters, sort, invalidLink }: DiscoverRoomsProps) {
  const { navigate, pending } = useDiscoveryNavigation(LISTING_FILTERS, LISTING_SORTS[0].value);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [listings, setListings] = useState<DiscoveryListing[]>(initial?.listings ?? []);
  const [cursor, setCursor] = useState(initial?.nextCursor ?? null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const markSaved = useCallback(
    (id: string, saved: boolean) =>
      setListings((current) => current.map((l) => (l.id === id ? { ...l, saved } : l))),
    [],
  );
  const save = useSaveListing(markSaved);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    const query = toSearchParams(LISTING_FILTERS, filters, { sort, cursor });
    const result = await getJson<ListingPage>(`/api/discovery/listings?${query}`);
    setLoadingMore(false);
    if (!result.ok) {
      setLoadError(result.message);
      return;
    }
    // A listing can move between pages while you browse (e.g. edited); never show it twice.
    setListings((current) => {
      const seen = new Set(current.map((l) => l.id));
      return [...current, ...result.data.listings.filter((l) => !seen.has(l.id))];
    });
    setCursor(result.data.nextCursor);
  };

  const filterCount = activeFilterCount(filters);
  const apply = (values: FilterValues) => navigate(values, sort);

  return (
    <PageContainer>
      <PageHeader
        title="Discover rooms"
        description="Rooms and flats listed by owners, authorised representatives and current flatmates. Saving a room keeps it for later — it isn't a roommate match."
        actions={
          <ButtonLink
            href="/discover/rooms/saved"
            variant="secondary"
            leadingIcon={<Bookmark aria-hidden="true" className="size-4" />}
          >
            Saved rooms
          </ButtonLink>
        }
      />

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <FilterButton count={filterCount} onClick={() => setFiltersOpen(true)} />
        <div className="ml-auto w-full sm:w-auto">
          <SortSelect
            id="room-sort"
            value={sort}
            options={LISTING_SORTS}
            onChange={(next) => navigate(filters, next)}
          />
        </div>
      </div>
      <div className="mt-3">
        <ActiveFilters defs={LISTING_FILTERS} values={filters} onChange={apply} />
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {pending ? "Updating results…" : ""}
      </p>

      <div
        className={cn("mt-5 transition-opacity", pending && "pointer-events-none opacity-60")}
        aria-busy={pending}
      >
        {invalidLink ? (
          <ErrorState
            title="Some filters in this link aren't valid"
            description="Clear the filters to see all rooms."
            action={<Button onClick={() => apply({})}>Clear filters</Button>}
          />
        ) : listings.length === 0 ? (
          <EmptyState
            icon={<Search />}
            size="page"
            headingLevel="h2"
            title={filterCount > 0 ? "No rooms match these filters" : "No rooms listed yet"}
            description={
              filterCount > 0
                ? "Try a wider rent range, another area or fewer amenities."
                : "When members list rooms or flats, they'll appear here. You can list your own place too."
            }
            action={
              filterCount > 0 ? (
                <Button variant="secondary" onClick={() => apply({})}>
                  Clear filters
                </Button>
              ) : (
                <ButtonLink href="/listings" variant="secondary">
                  Go to My listings
                </ButtonLink>
              )
            }
          />
        ) : (
          <>
            <ResponsiveGrid>
              {listings.map((listing) => (
                <PropertyListingCard
                  key={listing.id}
                  listing={listingCardFromPublic(listing)}
                  saved={listing.saved}
                  saveBusy={save.busy.has(listing.id)}
                  onToggleSave={() => save.toggle(listing.id, listing.saved)}
                  detailsHref={`/discover/rooms/${listing.id}`}
                />
              ))}
            </ResponsiveGrid>
            <LoadMore
              hasMore={cursor !== null}
              loading={loadingMore}
              error={loadError}
              onLoadMore={loadMore}
              shown={listings.length}
              noun="room"
            />
          </>
        )}
      </div>

      <p className="mt-8 text-caption text-ink-muted">
        Locations are approximate areas. The exact address is shared by the person listing, later
        and by choice. Never pay a deposit before you&apos;ve seen the place.{" "}
        <Link
          href="/listings"
          className="font-semibold text-primary-700 underline underline-offset-2"
        >
          List your own place
        </Link>
      </p>

      <FilterModal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter rooms"
        description="Filters narrow the list; they don't rank anything."
        defs={LISTING_FILTERS}
        values={filters}
        onApply={(values) => {
          setFiltersOpen(false);
          apply(values);
        }}
      />
    </PageContainer>
  );
}
