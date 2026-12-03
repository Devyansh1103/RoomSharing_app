import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RoommateDetailView } from "@/features/roommates/roommate-detail";
import { getRoommateDetail } from "@/server/discovery/roommates";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Profile" };

export default async function Page({ params }: PageProps<"/discover/roommates/[profileId]">) {
  const userId = await requirePageUserId();
  const { profileId } = await params;
  // People outside discovery (hidden, inactive, no housing plans) don't exist here.
  const detail = await getRoommateDetail(userId, profileId);
  if (!detail) notFound();
  if (detail.own) redirect("/profile");
  return <RoommateDetailView detail={detail} />;
}
