import type { Metadata } from "next";
import { DISCOVERY_PAGE } from "@/lib/discovery/catalog";
import { SavedRooms } from "@/features/rooms/saved-rooms";
import { listSavedListings } from "@/server/discovery/listings";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Saved rooms" };

export default async function Page() {
  const userId = await requirePageUserId();
  const result = await listSavedListings(userId, {
    cursor: null,
    limit: DISCOVERY_PAGE.defaultSize,
  });
  return <SavedRooms initial={result.ok ? result.page : { saved: [], nextCursor: null }} />;
}
