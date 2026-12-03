import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoomDetail } from "@/features/rooms/room-detail";
import { getDiscoveryListing } from "@/server/discovery/listings";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Room details" };

export default async function Page({ params }: PageProps<"/discover/rooms/[listingId]">) {
  const userId = await requirePageUserId();
  const { listingId } = await params;
  // Only active listings of active accounts; everything else doesn't exist for members.
  const detail = await getDiscoveryListing(userId, listingId);
  if (!detail) notFound();
  return <RoomDetail detail={detail} />;
}
