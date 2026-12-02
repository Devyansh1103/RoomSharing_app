import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LifestyleQuestionnaire } from "@/features/lifestyle/lifestyle-questionnaire";
import { getOwnerLifestyle } from "@/server/lifestyle/service";
import { requirePageUserId } from "@/server/profile/page-data";
import { getOwnerProfile } from "@/server/profile/service";

export const metadata: Metadata = { title: "Lifestyle" };

export default async function Page() {
  const userId = await requirePageUserId();
  const profile = await getOwnerProfile(userId);
  // Lifestyle answers belong to a profile: create that first.
  if (!profile) redirect("/profile/setup");
  const lifestyle = await getOwnerLifestyle(userId);
  return (
    <LifestyleQuestionnaire
      initial={lifestyle.ok ? lifestyle.lifestyle : null}
      profileVisibility={profile.visibility}
    />
  );
}
