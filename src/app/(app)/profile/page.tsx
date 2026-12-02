import type { Metadata } from "next";
import { MyProfile } from "@/features/profile/my-profile";
import { getOwnerLifestyle } from "@/server/lifestyle/service";
import { requirePageUserId } from "@/server/profile/page-data";
import { getOwnerProfile, getProfilePreview } from "@/server/profile/service";

export const metadata: Metadata = { title: "My profile" };

export default async function Page() {
  const userId = await requirePageUserId();
  const [profile, preview, lifestyle] = await Promise.all([
    getOwnerProfile(userId),
    getProfilePreview(userId),
    getOwnerLifestyle(userId),
  ]);
  return (
    <MyProfile
      profile={profile}
      preview={preview}
      lifestyle={lifestyle.ok ? lifestyle.lifestyle : null}
    />
  );
}
