import type { Metadata } from "next";
import { MatchesNeedProfile, MatchesView } from "@/features/matches/matches-view";
import { listMatches } from "@/server/matching/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Matches" };

export default async function Page() {
  const userId = await requirePageUserId();
  // Same service as GET /api/matches.
  const result = await listMatches(userId);
  if (!result.ok) return <MatchesNeedProfile />;
  return (
    <MatchesView
      // The view keeps the list in state; new server data (e.g. after an unmatch, or coming back
      // to a page Next kept mounted) must start it afresh rather than be ignored.
      key={[...result.page.matches.map((m) => m.id), result.page.nextCursor].join(",")}
      initial={result.page}
    />
  );
}
