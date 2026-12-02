import type { Metadata } from "next";
import { MyProfile } from "@/features/profile/my-profile";
import { getOwnerHousing } from "@/server/housing/service";
import { getOwnerLifestyle } from "@/server/lifestyle/service";
import { requirePageUserId } from "@/server/profile/page-data";
import { getOwnerProfile, getProfilePreview } from "@/server/profile/service";

export const metadata: Metadata = { title: "My profile" };

export default async function Page() {
  const userId = await requirePageUserId();
  const [profile, preview, lifestyle, housing] = await Promise.all([
    getOwnerProfile(userId),
    getProfilePreview(userId),
    getOwnerLifestyle(userId),
    getOwnerHousing(userId),
  ]);
  return (
    <MyProfile
      profile={profile}
      preview={preview}
      lifestyle={lifestyle.ok ? lifestyle.lifestyle : null}
      housing={housing.ok ? housing.housing : null}
    />
  );
}
