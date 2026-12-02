import type { Metadata } from "next";
import { DiscoverRoommates } from "@/features/roommates/discover-roommates";

export const metadata: Metadata = { title: "Discover roommates" };

export default function Page() {
  return <DiscoverRoommates />;
}
