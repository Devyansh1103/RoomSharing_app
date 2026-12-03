import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoomDetail } from "@/features/rooms/room-detail";
import { getDiscoveryListing } from "@/server/discovery/listings";
import { inquiryStateFor } from "@/server/inquiries/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Room details" };

export default async function Page({ params }: PageProps<"/discover/rooms/[listingId]">) {
  const userId = await requirePageUserId();
  const { listingId } = await params;
  // Only active listings of active accounts; everything else doesn't exist for members.
  const detail = await getDiscoveryListing(userId, listingId);
  if (!detail) notFound();
  // The viewer's own inquiry about this room, if any (Phase 9). Owners can't ask about their own.
  const inquiry = detail.own ? null : await inquiryStateFor(userId, listingId);
  return (
    <RoomDetail
      // Fresh state when the inquiry changes (Next keeps visited routes mounted).
      key={
        inquiry?.kind === "active"
          ? `${inquiry.inquiry.id}:${inquiry.inquiry.status}`
          : inquiry?.kind
      }
      detail={detail}
      inquiry={inquiry}
    />
  );
}
