import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfileSetupWizard } from "@/features/profile/profile-setup-wizard";
import { requirePageUserId } from "@/server/profile/page-data";
import { getOwnerProfile, listInterests } from "@/server/profile/service";

export const metadata: Metadata = { title: "Create your profile" };

export default async function Page() {
  const userId = await requirePageUserId();
  // One profile per account: people who already have one edit it instead.
  if (await getOwnerProfile(userId)) redirect("/profile/edit");
  return <ProfileSetupWizard catalog={await listInterests()} />;
}
