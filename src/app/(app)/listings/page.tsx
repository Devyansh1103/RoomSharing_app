import type { Metadata } from "next";
import { MyListings } from "@/features/listings/my-listings";
import { listOwnerListings } from "@/server/listings/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "My listings" };

export default async function Page() {
  const userId = await requirePageUserId();
  return <MyListings initial={await listOwnerListings(userId)} />;
}
