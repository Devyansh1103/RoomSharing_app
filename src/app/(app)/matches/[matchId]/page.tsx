import type { Metadata } from "next";
import { MatchDetailView, MatchUnavailable } from "@/features/matches/match-detail";
import { getMatch } from "@/server/matching/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Match" };

export default async function Page({ params }: PageProps<"/matches/[matchId]">) {
  const userId = await requirePageUserId();
  const { matchId } = await params;
  // Same service as GET /api/matches/:matchId: anyone but the two people gets "not available".
  const match = await getMatch(userId, matchId);
  if (!match) return <MatchUnavailable />;
  return <MatchDetailView match={match} />;
}
