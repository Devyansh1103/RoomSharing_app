import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListingManagement } from "@/features/listings/listing-management";
import { getOwnerListing } from "@/server/listings/service";
import { requirePageUserId } from "@/server/profile/page-data";
import { listingCheckView } from "@/server/verification/property";

export const metadata: Metadata = { title: "Manage listing" };

export default async function Page({ params }: PageProps<"/listings/[listingId]">) {
  const userId = await requirePageUserId();
  const { listingId } = await params;
  // Owner-only page: other people's listings (any status) are not found.
  const listing = await getOwnerListing(userId, listingId);
  if (!listing) notFound();
  // Phase 12: the listing's review, as GET /api/listings/:id/verification returns it.
  const verification = await listingCheckView(userId, listingId);
  return <ListingManagement initial={listing} verification={verification} />;
}
