import type { Metadata } from "next";
import { MatchesView } from "@/features/matches/matches-view";

export const metadata: Metadata = { title: "Matches" };

export default function Page() {
  return <MatchesView />;
}
