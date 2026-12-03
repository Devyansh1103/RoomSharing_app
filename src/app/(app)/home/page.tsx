import type { Metadata } from "next";
import { HomeDashboard } from "@/features/home/home-dashboard";
import { listMatches } from "@/server/matching/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Home" };

export default async function Page() {
  const userId = await requirePageUserId();
  // Real recent matches (Phase 8); none without a profile.
  const result = await listMatches(userId, { limit: 3 });
  return <HomeDashboard recentMatches={result.ok ? result.page.matches : []} />;
}
