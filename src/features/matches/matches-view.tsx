"use client";

import { HeartHandshake, MessageSquareText, UserRoundPlus, UserX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader, ResponsiveGrid } from "@/components/layout/page";
import { CompatibilityRing } from "@/components/product/compatibility";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { getJson } from "@/features/auth/api-client";
import { LoadMore } from "@/features/discovery/load-more";
import { formatDate } from "@/lib/format";
import { todayInMarket } from "@/lib/housing/values";
import type { MatchListItem, MatchPage } from "@/lib/matching/types";

/** "12 Dec" in the market's time zone, from a UTC timestamp. */
export const matchedOn = (iso: string) => formatDate(todayInMarket(new Date(iso)));

/**
 * Matches (Phase 8). Roommate matches are real: people who liked each other, loaded from the
 * server (first page on the server, more on demand). Room inquiries live on their own pages
 * (Phase 9); the tab links there.
 */
export function MatchesView({ initial }: { initial: MatchPage }) {
  const [matches, setMatches] = useState(initial.matches);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMore = async () => {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    const result = await getJson<MatchPage>(`/api/matches?cursor=${encodeURIComponent(cursor)}`);
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setMatches((current) => {
      const seen = new Set(current.map((m) => m.id));
      return [...current, ...result.data.matches.filter((m) => !seen.has(m.id))];
    });
    setCursor(result.data.nextCursor);
  };

  const matchesPanel =
    matches.length === 0 ? (
      <EmptyState
        icon={<HeartHandshake />}
        title="No matches yet"
        description="A match happens when you and another person are both interested in each other. Say you're interested in people you'd like to live with — if they feel the same, they'll appear here."
        action={<ButtonLink href="/discover/roommates">Discover roommates</ButtonLink>}
      />
    ) : (
      <>
        <ResponsiveGrid as="ul">
          {matches.map((match) => (
            <MatchCard key={match.id} match={match} />
          ))}
        </ResponsiveGrid>
        {(cursor || error) && (
          <LoadMore
            hasMore={cursor !== null}
            loading={loading}
            error={error}
            onLoadMore={() => void loadMore()}
            shown={matches.length}
            noun="match"
          />
        )}
      </>
    );

  return (
    <PageContainer>
      <PageHeader
        title="Matches"
        description="People who are interested in you too. Compatibility is an estimate from what you each share — a starting point for a conversation, not a verdict."
      />
      <Tabs
        className="mt-6"
        label="Connections"
        tabs={[
          {
            id: "matches",
            label: "Roommate matches",
            count: matches.length,
            content: matchesPanel,
          },
          {
            id: "inquiries",
            label: "Room inquiries",
            content: <InquiriesPointer />,
          },
        ]}
      />
    </PageContainer>
  );
}

function MatchCard({ match }: { match: MatchListItem }) {
  const { counterpart } = match;
  if (!counterpart.available) {
    return (
      <li className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-ink-muted">
            <UserX aria-hidden="true" className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-subheading font-semibold text-ink">Member unavailable</h3>
            <p className="text-caption text-ink-muted">
              Their profile is hidden or their account isn&apos;t active right now.
            </p>
          </div>
        </div>
        <p className="mt-3 text-caption text-ink-muted">Matched {matchedOn(match.matchedAt)}</p>
        <ButtonLink href={`/matches/${match.id}`} variant="secondary" className="mt-4">
          Details<span className="sr-only"> of this match</span>
        </ButtonLink>
      </li>
    );
  }
  const { profile, compatibility } = counterpart;
  return (
    <li className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs">
      <div className="flex items-start gap-3">
        <Avatar name={profile.displayName} src={profile.photo?.url} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-subheading font-semibold text-ink">
            <Link href={`/matches/${match.id}`} className="hover:underline focus-visible:underline">
              {profile.displayName}
            </Link>
          </h3>
          {profile.occupationTitle && (
            <p className="truncate text-caption text-ink-muted">{profile.occupationTitle}</p>
          )}
          <p className="mt-1 text-caption text-ink-muted">Matched {matchedOn(match.matchedAt)}</p>
        </div>
      </div>
      <div className="mt-3">
        {compatibility.score !== null ? (
          <CompatibilityRing
            estimate={{
              score: compatibility.score,
              highlights: [],
              differences: [],
              isSample: false,
            }}
            size="sm"
          />
        ) : (
          <Badge tone="neutral" size="md">
            Not enough shared to estimate
          </Badge>
        )}
        <p className="mt-1.5 text-micro text-ink-muted">
          Based on {compatibility.coverage}% of what we compare
        </p>
      </div>
      <ButtonLink href={`/matches/${match.id}`} variant="secondary" className="mt-4">
        View match<span className="sr-only"> with {profile.displayName}</span>
      </ButtonLink>
    </li>
  );
}

/**
 * Room inquiries have their own pages since Phase 9 (/inquiries). The tab stays (D15) and
 * points there, so the two flows are never mixed in one list.
 */
function InquiriesPointer() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-body-sm text-ink-muted">
        Room inquiries go to a listing&apos;s provider. They&apos;re separate from roommate matches,
        so they have their own pages.
      </p>
      <div className="flex flex-wrap gap-3">
        <ButtonLink
          href="/inquiries/sent"
          leadingIcon={<MessageSquareText aria-hidden="true" className="size-4" />}
        >
          Inquiries you sent
        </ButtonLink>
        <ButtonLink href="/inquiries/received" variant="secondary">
          Inquiries about your listings
        </ButtonLink>
      </div>
    </div>
  );
}

/** Shown instead of matches when the viewer has no profile yet. */
export function MatchesNeedProfile() {
  return (
    <PageContainer>
      <PageHeader title="Matches" />
      <EmptyState
        className="mt-6"
        icon={<UserRoundPlus />}
        size="page"
        headingLevel="h2"
        title="Create your profile first"
        description="Matches start with your profile: people need to see who you are before you can both say you're interested."
        action={<ButtonLink href="/profile/setup">Create your profile</ButtonLink>}
      />
    </PageContainer>
  );
}
