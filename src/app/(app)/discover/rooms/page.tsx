import type { Metadata } from "next";
import { LISTING_SORTS } from "@/lib/discovery/catalog";
import { parseDiscoveryQuery } from "@/lib/discovery/query";
import { DiscoverRooms } from "@/features/rooms/discover-rooms";
import { listDiscoveryListings } from "@/server/discovery/listings";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Discover rooms" };

export default async function Page({ searchParams }: PageProps<"/discover/rooms">) {
  const userId = await requirePageUserId();
  // The same parser and service as GET /api/discovery/listings, so the first page and
  // "Show more" always agree.
  const parsed = parseDiscoveryQuery("listings", { ...(await searchParams), cursor: undefined });
  if (!parsed.ok) {
    return <DiscoverRooms initial={null} filters={{}} sort={LISTING_SORTS[0].value} invalidLink />;
  }
  const result = await listDiscoveryListings(userId, parsed.query);
  const key = JSON.stringify([parsed.query.filters, parsed.query.sort]);
  return (
    <DiscoverRooms
      // New filters → fresh list state (loaded pages, cursor).
      key={key}
      initial={result.ok ? result.page : { listings: [], nextCursor: null }}
      filters={parsed.query.filters}
      sort={parsed.query.sort}
    />
  );
}
