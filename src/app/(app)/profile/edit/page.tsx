import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfileEditForm } from "@/features/profile/profile-edit-form";
import { requirePageUserId } from "@/server/profile/page-data";
import { getOwnerProfile, listInterests } from "@/server/profile/service";

export const metadata: Metadata = { title: "Edit profile" };

export default async function Page() {
  const userId = await requirePageUserId();
  const [profile, catalog] = await Promise.all([getOwnerProfile(userId), listInterests()]);
  if (!profile) redirect("/profile/setup");
  return <ProfileEditForm initialProfile={profile} catalog={catalog} />;
}
