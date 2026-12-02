import type { Metadata } from "next";
import { DiscoverRooms } from "@/features/rooms/discover-rooms";

export const metadata: Metadata = { title: "Discover rooms" };

export default function Page() {
  return <DiscoverRooms />;
}
