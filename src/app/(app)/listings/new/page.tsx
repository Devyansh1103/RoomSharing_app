import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CreateListing } from "@/features/listings/create-listing";
import { requirePageUserId } from "@/server/profile/page-data";
import { getOwnerProfile } from "@/server/profile/service";

export const metadata: Metadata = { title: "Create a listing" };

export default async function Page() {
  const userId = await requirePageUserId();
  // A listing is shown with the provider's profile name: create the profile first.
  if (!(await getOwnerProfile(userId))) redirect("/profile/setup");
  return <CreateListing />;
}
