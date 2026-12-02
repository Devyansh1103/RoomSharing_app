import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HousingPreferencesFlow } from "@/features/housing/housing-preferences-flow";
import { getOwnerHousing } from "@/server/housing/service";
import { requirePageUserId } from "@/server/profile/page-data";
import { getOwnerProfile } from "@/server/profile/service";

export const metadata: Metadata = { title: "Housing preferences" };

export default async function Page() {
  const userId = await requirePageUserId();
  const profile = await getOwnerProfile(userId);
  // Housing preferences belong to a profile: create that first.
  if (!profile) redirect("/profile/setup");
  const housing = await getOwnerHousing(userId);
  return (
    <HousingPreferencesFlow
      initial={housing.ok ? housing.housing : null}
      profileVisibility={profile.visibility}
    />
  );
}
