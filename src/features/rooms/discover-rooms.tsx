"use client";

import { Bookmark, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { DemoNotice } from "@/components/feedback/preview-notices";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader, ResponsiveGrid } from "@/components/layout/page";
import { PropertyListingCard } from "@/components/product/listing-card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form-controls";
import { demoListings } from "@/data/demo";
import { useDemoSession } from "@/features/demo-session/demo-session";
import { cn } from "@/lib/cn";
import { pluralize } from "@/lib/format";
import { roomTypeLabel } from "@/lib/labels";
import type { Listing, RoomType } from "@/types/domain";
import { useListingPreviews } from "./listing-previews";

type SortKey = "soonest" | "confirmed";

const roomTypes = Object.keys(roomTypeLabel) as RoomType[];

function sortListings(listings: Listing[], sort: SortKey): Listing[] {
  const copy = [...listings];
  if (sort === "soonest") copy.sort((a, b) => a.availableFrom.localeCompare(b.availableFrom));
  if (sort === "confirmed")
    copy.sort((a, b) => b.availabilityConfirmedOn.localeCompare(a.availabilityConfirmedOn));
  return copy;
}

export function DiscoverRooms() {
  const { savedListingIds } = useDemoSession();
  const previews = useListingPreviews();
  const [query, setQuery] = useState("");
  const [types, setTypes] = useState<ReadonlySet<RoomType>>(() => new Set());
  const [savedOnly, setSavedOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("soonest");

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = demoListings.filter((listing) => {
      if (types.size > 0 && !types.has(listing.roomType)) return false;
      if (savedOnly && !savedListingIds.has(listing.id)) return false;
      if (q && !`${listing.title} ${listing.locality.name}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return sortListings(filtered, sort);
  }, [query, types, savedOnly, savedListingIds, sort]);

  const toggleType = (type: RoomType) =>
    setTypes((current) => {
      const next = new Set(current);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });

  const chip = (selected: boolean) =>
    cn(
      "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-label font-semibold transition-colors",
      selected
        ? "border-primary-600 bg-primary-50 text-primary-800"
        : "border-line-strong bg-surface text-ink-muted hover:text-ink",
    );

  return (
    <PageContainer>
      <PageHeader
        title="Discover rooms"
        description="Rooms and flats from current flatmates, owners and authorised representatives. Asking about a room sends an inquiry to the provider — it isn't a roommate match."
      />
      <DemoNotice className="mt-4" />

      <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="w-full lg:max-w-sm">
          <label htmlFor="room-search" className="sr-only">
            Search rooms by title or area
          </label>
          <Input
            id="room-search"
            type="search"
            placeholder="Search by title or area"
            leadingIcon={<Search />}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="flex items-end gap-2 lg:ml-auto">
          <div className="w-full sm:w-56">
            <label htmlFor="room-sort" className="mb-1.5 block text-label font-semibold text-ink">
              Sort by
            </label>
            <Select
              id="room-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              options={[
                { value: "soonest", label: "Available soonest" },
                { value: "confirmed", label: "Recently confirmed" },
              ]}
            />
          </div>
        </div>
      </div>

      <div
        role="group"
        aria-label="Filter by room type"
        className="mt-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]"
      >
        {roomTypes.map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={types.has(type)}
            className={chip(types.has(type))}
            onClick={() => toggleType(type)}
          >
            {roomTypeLabel[type]}
          </button>
        ))}
        <span aria-hidden="true" className="mx-1 w-px shrink-0 self-stretch bg-line" />
        <button
          type="button"
          aria-pressed={savedOnly}
          className={chip(savedOnly)}
          onClick={() => setSavedOnly((v) => !v)}
        >
          <Bookmark aria-hidden="true" className={cn("size-4", savedOnly && "fill-current")} />
          Saved ({savedListingIds.size})
        </button>
      </div>

      <p className="mt-5 mb-3 text-body-sm text-ink-muted" aria-live="polite">
        {pluralize(results.length, "room")} in the sample
      </p>

      {results.length === 0 ? (
        <EmptyState
          icon={savedOnly ? <Bookmark /> : <Search />}
          title={savedOnly ? "No saved rooms yet" : "No rooms match"}
          description={
            savedOnly
              ? "Use the bookmark on any listing to keep it here during this session."
              : "Try another area or clear the room-type filters."
          }
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery("");
                setTypes(new Set());
                setSavedOnly(false);
              }}
            >
              Show all rooms
            </Button>
          }
        />
      ) : (
        <ResponsiveGrid>
          {results.map((listing) => (
            <PropertyListingCard
              key={listing.id}
              listing={listing}
              {...previews.cardProps(listing)}
            />
          ))}
        </ResponsiveGrid>
      )}
      {previews.modals}
    </PageContainer>
  );
}
