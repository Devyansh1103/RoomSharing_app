import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ListingEditor } from "@/features/listings/listing-editor";
import { getOwnerListing } from "@/server/listings/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Edit listing" };

export default async function Page({ params }: PageProps<"/listings/[listingId]/edit">) {
  const userId = await requirePageUserId();
  const { listingId } = await params;
  // Scoped to the signed-in owner: anyone else's listing is simply not found.
  const listing = await getOwnerListing(userId, listingId);
  if (!listing) notFound();
  // Listings under review or archived can't be edited; the management page explains why.
  if (!listing.editable) redirect(`/listings/${listing.id}`);
  return <ListingEditor initial={listing} />;
}
