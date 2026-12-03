"use client";

import { HeartHandshake, MessageSquareText, UserRoundPlus, UserX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DemoNotice } from "@/components/feedback/preview-notices";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader, ResponsiveGrid } from "@/components/layout/page";
import { CompatibilityRing } from "@/components/product/compatibility";
import { LocationDisplay } from "@/components/product/details";
import { RoomIllustration } from "@/components/product/placeholders";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { demoInquiries, findDemoListing } from "@/data/demo";
import { getJson } from "@/features/auth/api-client";
import { useDemoSession } from "@/features/demo-session/demo-session";
import { LoadMore } from "@/features/discovery/load-more";
import { useListingPreviews } from "@/features/rooms/listing-previews";
import { formatDate, formatMoney, rentBasisLabel } from "@/lib/format";
import { todayInMarket } from "@/lib/housing/values";
import type { MatchListItem, MatchPage } from "@/lib/matching/types";
import type { InquiryStatus } from "@/types/domain";

const inquiryStatus: Record<
  InquiryStatus,
  { label: string; tone: "info" | "success" | "neutral" }
> = {
  sent: { label: "Awaiting reply", tone: "info" },
  responded: { label: "Provider replied", tone: "success" },
  listing_unavailable: { label: "No longer available", tone: "neutral" },
};

/** "12 Dec" in the market's time zone, from a UTC timestamp. */
export const matchedOn = (iso: string) => formatDate(todayInMarket(new Date(iso)));

/**
 * Matches (Phase 8). Roommate matches are real: people who liked each other, loaded from the
 * server (first page on the server, more on demand). Room inquiries are still a sample until
 * the inquiry phase.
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
            content: <InquiriesSample />,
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

/** Phase 1 sample, unchanged in substance: inquiries arrive in a later phase. */
function InquiriesSample() {
  const { persona } = useDemoSession();
  const listingPreviews = useListingPreviews();
  const inquiries = persona === "new" ? [] : demoInquiries;
  return (
    <div className="space-y-4">
      <DemoNotice>
        Room inquiries aren&apos;t live yet. Everything in this tab is sample data.
      </DemoNotice>
      <p className="text-body-sm text-ink-muted">
        Inquiries you&apos;ve sent about rooms. They go to the listing provider and are separate
        from roommate matches.
      </p>
      {inquiries.length === 0 ? (
        <EmptyState
          icon={<MessageSquareText />}
          title="No room inquiries yet"
          description="Use “Ask about this room” on a listing to contact its provider."
          action={<ButtonLink href="/discover/rooms">Discover rooms</ButtonLink>}
        />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {inquiries.map((inquiry) => {
            const listing = findDemoListing(inquiry.listingId);
            if (!listing) return null;
            const status = inquiryStatus[inquiry.status];
            return (
              <li key={inquiry.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <RoomIllustration
                  variant={listing.illustration}
                  className="h-20 w-full shrink-0 rounded-lg sm:w-28"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="text-body-sm font-semibold text-ink">{listing.title}</h3>
                  <LocationDisplay localities={[listing.locality]} className="mt-0.5" />
                  <p className="mt-0.5 text-caption text-ink-muted">
                    {formatMoney(listing.rent)} {rentBasisLabel[listing.rentBasis]} · Sent{" "}
                    {formatDate(inquiry.sentOn)}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                  <Badge tone={status.tone} size="md">
                    {status.label}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={listingPreviews.cardProps(listing).onViewDetails}
                  >
                    View listing<span className="sr-only">: {listing.title}</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {listingPreviews.modals}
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
