import type { Metadata } from "next";
import { MyProfile } from "@/features/profile/my-profile";

export const metadata: Metadata = { title: "My profile" };

export default function Page() {
  return <MyProfile />;
}
