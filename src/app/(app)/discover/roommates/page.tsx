import type { Metadata } from "next";
import { ROOMMATE_SORTS } from "@/lib/discovery/catalog";
import { parseDiscoveryQuery } from "@/lib/discovery/query";
import { DiscoverRoommates, NeedsProfile } from "@/features/roommates/discover-roommates";
import { listRoommates, viewerProfile } from "@/server/discovery/roommates";
import { requirePageUserId } from "@/server/profile/page-data";
import { listInterests } from "@/server/profile/service";

export const metadata: Metadata = { title: "Discover roommates" };

export default async function Page({ searchParams }: PageProps<"/discover/roommates">) {
  const userId = await requirePageUserId();
  const viewer = await viewerProfile(userId);
  if (!viewer) return <NeedsProfile />;
  const interestOptions = (await listInterests()).map((i) => ({ value: i.slug, label: i.label }));
  // Same parser and service as GET /api/discovery/roommates.
  const parsed = parseDiscoveryQuery("roommates", { ...(await searchParams), cursor: undefined });
  if (!parsed.ok) {
    return (
      <DiscoverRoommates
        initial={null}
        filters={{}}
        sort={ROOMMATE_SORTS[0].value}
        interestOptions={interestOptions}
        viewerVisibility={viewer.visibility}
        invalidLink
      />
    );
  }
  const result = await listRoommates(userId, parsed.query);
  return (
    <DiscoverRoommates
      // New filters → fresh deck state.
      key={JSON.stringify([parsed.query.filters, parsed.query.sort])}
      initial={result.ok ? result.page : { people: [], nextCursor: null }}
      filters={parsed.query.filters}
      sort={parsed.query.sort}
      interestOptions={interestOptions}
      viewerVisibility={viewer.visibility}
    />
  );
}
