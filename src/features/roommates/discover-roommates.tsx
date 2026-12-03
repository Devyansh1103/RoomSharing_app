"use client";

import {
  EyeOff,
  Heart,
  RotateCcw,
  Search,
  Undo2,
  UserRoundPlus,
  UsersRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { PageContainer, PageHeader, ResponsiveGrid } from "@/components/layout/page";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { deleteJson, getJson } from "@/features/auth/api-client";
import {
  ActiveFilters,
  activeFilterCount,
  FilterButton,
  FilterModal,
  SortSelect,
  useDiscoveryNavigation,
} from "@/features/discovery/filters";
import { LoadMore } from "@/features/discovery/load-more";
import { toCardData } from "@/features/profile/components/public-profile-preview";
import { cn } from "@/lib/cn";
import {
  ROOMMATE_FILTERS,
  ROOMMATE_SORTS,
  type FilterOption,
  type RoommateSort,
} from "@/lib/discovery/catalog";
import { toSearchParams, type FilterValues } from "@/lib/discovery/query";
import type { RoommateActionValue, RoommatePage } from "@/lib/discovery/types";
import type { ProfileVisibilityValue } from "@/lib/profile/catalog";
import type { PublicProfile } from "@/lib/profile/types";
import { MatchDialog, type NewMatch } from "@/features/matches/match-dialog";
import { PersonModal } from "./person-modal";
import { SwipeDeck } from "./swipe-deck";
import { firstName, useRoommateActions } from "./use-roommate-actions";

export interface DiscoverRoommatesProps {
  /** First page, loaded on the server with the same filters; null if the link was invalid. */
  initial: RoommatePage | null;
  filters: FilterValues;
  sort: RoommateSort;
  interestOptions: FilterOption[];
  viewerVisibility: ProfileVisibilityValue;
  invalidLink?: boolean;
}

/** Load the next page when this few undecided people are left in the deck. */
const PREFETCH_AT = 3;

/**
 * Roommate discovery: one person at a time (swipe or buttons) or a grid. Each choice is saved
 * on the server before the card moves on. A like stays private unless the other person likes
 * back: then the server creates the match and says so in its response, and only then does the
 * "It's a match" dialog open (Phase 8).
 */
export function DiscoverRoommates({
  initial,
  filters,
  sort,
  interestOptions,
  viewerVisibility,
  invalidLink,
}: DiscoverRoommatesProps) {
  const toast = useToast();
  const { navigate, pending } = useDiscoveryNavigation(ROOMMATE_FILTERS, ROOMMATE_SORTS[0].value);
  const actions = useRoommateActions();
  const [view, setView] = useState<"deck" | "grid">("deck");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [people, setPeople] = useState<PublicProfile[]>(initial?.people ?? []);
  const [cursor, setCursor] = useState(initial?.nextCursor ?? null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Choices made on this page, newest first (all saved on the server). */
  const [choices, setChoices] = useState<{ id: string; action: RoommateActionValue }[]>([]);
  const [previewing, setPreviewing] = useState<PublicProfile | null>(null);
  const [resetting, setResetting] = useState(false);
  const [newMatch, setNewMatch] = useState<NewMatch | null>(null);

  const decisionOf = (id: string) => choices.find((c) => c.id === id)?.action;
  const queue = people.filter((p) => !decisionOf(p.id));
  const current = queue[0];
  const dynamicOptions = { interests: interestOptions };
  const filterCount = activeFilterCount(filters);
  const apply = (values: FilterValues) => navigate(values, sort);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    const query = toSearchParams(ROOMMATE_FILTERS, filters, { sort, cursor });
    const result = await getJson<RoommatePage>(`/api/discovery/roommates?${query}`);
    setLoadingMore(false);
    if (!result.ok) {
      setLoadError(result.message);
      return;
    }
    setPeople((current) => {
      const seen = new Set(current.map((p) => p.id));
      return [...current, ...result.data.people.filter((p) => !seen.has(p.id))];
    });
    setCursor(result.data.nextCursor);
  }, [cursor, loadingMore, filters, sort]);

  /** Keeps the deck topped up so the next person is ready (called as cards are used up). */
  const topUp = (remaining: number) => {
    if (remaining <= PREFETCH_AT && cursor && !loadingMore) void loadMore();
  };

  const removePerson = (id: string) => setPeople((current) => current.filter((p) => p.id !== id));

  const decide = async (person: PublicProfile, action: RoommateActionValue) => {
    const outcome = await actions.decide(person.id, action);
    if (!outcome) return; // already being saved
    const name = firstName(person.displayName);
    const wasQueued = queue.some((p) => p.id === person.id);
    if (!outcome.ok) {
      if (outcome.gone) {
        removePerson(person.id);
        if (wasQueued) topUp(queue.length - 1);
        toast({ title: `${name} isn't available any more`, description: "We've moved on." });
      } else {
        toast({ title: "Your choice wasn't saved", description: outcome.message });
      }
      return;
    }
    setChoices((current) => [
      { id: person.id, action },
      ...current.filter((c) => c.id !== person.id),
    ]);
    setPreviewing(null);
    if (wasQueued) topUp(queue.length - 1);
    if (outcome.match?.isNew) {
      setNewMatch({ id: outcome.match.id, person });
      return;
    }
    toast(
      outcome.match
        ? { tone: "success", title: `You're already matched with ${name}` }
        : action === "LIKE"
          ? {
              tone: "success",
              title: `Interest in ${name} saved`,
              description: "It stays private unless they're interested in you too.",
            }
          : { title: `Passed on ${name}`, description: "You can undo this below." },
    );
  };

  const undo = async (person: PublicProfile) => {
    const outcome = await actions.undo(person.id);
    if (!outcome) return;
    if (!outcome.ok) {
      toast({ title: "Couldn't undo that", description: outcome.message });
      return;
    }
    setChoices((current) => current.filter((c) => c.id !== person.id));
    toast({ title: `${firstName(person.displayName)} is back in your list` });
  };

  const showPassedAgain = async () => {
    setResetting(true);
    const result = await deleteJson<{ cleared: number }>("/api/discovery/roommates/passes");
    if (!result.ok) {
      setResetting(false);
      toast({ title: "Couldn't bring them back", description: result.message });
      return;
    }
    // Start the list again from the first page (passes are gone; likes stay hidden).
    const query = toSearchParams(ROOMMATE_FILTERS, filters, { sort });
    const page = await getJson<RoommatePage>(`/api/discovery/roommates?${query}`);
    setResetting(false);
    if (page.ok) {
      setPeople(page.data.people);
      setCursor(page.data.nextCursor);
      setChoices((current) => current.filter((c) => c.action === "LIKE"));
      setLoadError(null);
    } else {
      setLoadError(page.message);
    }
    toast({
      title:
        result.data.cleared > 0
          ? `${result.data.cleared} ${result.data.cleared === 1 ? "person" : "people"} back in your list`
          : "You haven't passed on anyone",
    });
  };

  if (invalidLink) {
    return (
      <PageContainer>
        <PageHeader title="Discover roommates" />
        <ErrorState
          className="mt-6"
          title="Some filters in this link aren't valid"
          description="Clear the filters to see everyone."
          action={<Button onClick={() => apply({})}>Clear filters</Button>}
        />
      </PageContainer>
    );
  }

  const passedAgainButton = (
    <Button
      variant="secondary"
      disabled={resetting}
      leadingIcon={<RotateCcw aria-hidden="true" className="size-4" />}
      onClick={showPassedAgain}
    >
      Show people I passed
    </Button>
  );

  const clearFiltersButton = filterCount > 0 && (
    <Button variant="secondary" onClick={() => apply({})}>
      Clear filters
    </Button>
  );
  // Seen people this visit → "seen everyone"; otherwise say whether filters are the reason.
  // People already decided on are never shown again, with or without filters.
  const nobody =
    people.length > 0 ? (
      <EmptyState
        icon={<UsersRound />}
        size="page"
        headingLevel="h2"
        title="You've seen everyone for now"
        description="New people appear as they join and share their housing plans. If you passed on someone by mistake, you can see them again."
        action={
          <>
            <Button onClick={() => setView("grid")}>Review your choices</Button>
            {passedAgainButton}
            {clearFiltersButton}
          </>
        }
      />
    ) : filterCount > 0 ? (
      <EmptyState
        icon={<Search />}
        size="page"
        headingLevel="h2"
        title="No one new matches these filters"
        description="Filters only match details people chose to show, and people you've already decided on aren't shown again. Try fewer filters or a wider budget."
        action={
          <>
            {clearFiltersButton}
            {passedAgainButton}
          </>
        }
      />
    ) : (
      <EmptyState
        icon={<UsersRound />}
        size="page"
        headingLevel="h2"
        title="No one new to discover"
        description="New people appear as they join and share their housing plans. If you passed on someone by mistake, you can see them again."
        action={passedAgainButton}
      />
    );

  const decided = choices
    .map((c) => ({ ...c, person: people.find((p) => p.id === c.id) }))
    .filter((c): c is typeof c & { person: PublicProfile } => c.person !== undefined);

  return (
    <PageContainer>
      <PageHeader
        title="Discover roommates"
        description="People looking to share a home. Look at what lines up, then decide: interested, or not for you."
      />

      {viewerVisibility === "HIDDEN" && (
        <Card tone="sage" className="mt-4 flex items-start gap-3 p-4">
          <EyeOff aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-sage-700" />
          <p className="text-body-sm text-ink">
            Your profile is hidden, so people you&apos;re interested in can&apos;t see you.{" "}
            <Link href="/profile/edit" className="font-semibold text-primary-700 underline">
              Change visibility
            </Link>
          </p>
        </Card>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <FilterButton count={filterCount} onClick={() => setFiltersOpen(true)} />
        <SegmentedControl
          label="Discovery view"
          value={view}
          onChange={setView}
          options={[
            { value: "deck", label: "One at a time" },
            { value: "grid", label: "Browse all" },
          ]}
        />
        <div className="w-full sm:ml-auto sm:w-auto">
          <SortSelect
            id="people-sort"
            value={sort}
            options={ROOMMATE_SORTS}
            onChange={(next) => navigate(filters, next)}
          />
        </div>
      </div>
      <div className="mt-3">
        <ActiveFilters
          defs={ROOMMATE_FILTERS}
          values={filters}
          dynamicOptions={dynamicOptions}
          onChange={apply}
        />
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {pending ? "Updating results…" : ""}
      </p>

      <div
        className={cn("mt-6 transition-opacity", pending && "pointer-events-none opacity-60")}
        aria-busy={pending}
      >
        {view === "deck" ? (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:gap-10">
            <div>
              {!current && loadingMore ? (
                <p className="py-16 text-center text-body-sm text-ink-muted" role="status">
                  Finding more people…
                </p>
              ) : !current && loadError ? (
                <ErrorState
                  title="We couldn't load more people"
                  description={loadError}
                  action={<Button onClick={() => void loadMore()}>Try again</Button>}
                />
              ) : !current && cursor ? (
                <div className="py-16 text-center">
                  <Button onClick={() => void loadMore()}>Load more people</Button>
                </div>
              ) : (
                <SwipeDeck
                  current={current ? toCardData(current) : undefined}
                  hasNext={queue.length > 1}
                  busy={current ? actions.busy.has(current.id) : false}
                  onDecide={(action) => current && void decide(current, action)}
                  onViewProfile={() => current && setPreviewing(current)}
                  empty={nobody}
                />
              )}
            </div>
            <aside aria-labelledby="session-choices" className="space-y-4">
              <Card className="p-5">
                <h2 id="session-choices" className="text-subheading font-semibold text-ink">
                  Your choices
                </h2>
                <p className="mt-0.5 text-caption text-ink-muted">
                  Saved to your account. Undo puts someone back in your list.
                </p>
                {decided.length === 0 ? (
                  <p className="mt-4 text-body-sm text-ink-muted">
                    People you mark as interested or not for you will appear here.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-line">
                    {decided.map(({ person, action }) => (
                      <li key={person.id} className="flex items-center gap-3 py-2.5">
                        <Avatar name={person.displayName} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-body-sm font-medium text-ink">
                            {person.displayName}
                          </p>
                          <p className="flex items-center gap-1 text-caption text-ink-muted">
                            {action === "LIKE" ? (
                              <>
                                <Heart aria-hidden="true" className="size-3.5 text-coral-600" />{" "}
                                Interested
                              </>
                            ) : (
                              <>
                                <X aria-hidden="true" className="size-3.5" /> Not for me
                              </>
                            )}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={actions.busy.has(person.id)}
                          leadingIcon={<Undo2 aria-hidden="true" className="size-4" />}
                          onClick={() => void undo(person)}
                          aria-label={`Undo choice for ${person.displayName}`}
                        >
                          Undo
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card tone="sage" className="p-5">
                <h2 className="text-subheading font-semibold text-ink">How this works</h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-body-sm text-ink-muted">
                  <li>
                    &ldquo;Interested&rdquo; is private. If they&apos;re interested in you too,
                    it&apos;s a match and you&apos;ll both find each other in Matches.
                  </li>
                  <li>People you pass on won&apos;t be shown again unless you undo.</li>
                  <li>You only see what each person chose to share — never contact details.</li>
                </ul>
              </Card>
            </aside>
          </div>
        ) : people.length === 0 ? (
          nobody
        ) : (
          <>
            <ResponsiveGrid>
              {people.map((person) => {
                const decision = decisionOf(person.id);
                const toggle = (action: RoommateActionValue) =>
                  decision === action ? void undo(person) : void decide(person, action);
                return (
                  <RoommateProfileCard
                    key={person.id}
                    profile={toCardData(person)}
                    hideCompatibility
                    decision={
                      decision === "LIKE"
                        ? "interested"
                        : decision === "PASS"
                          ? "passed"
                          : undefined
                    }
                    actionsDisabled={actions.busy.has(person.id)}
                    onPass={() => toggle("PASS")}
                    onInterested={() => toggle("LIKE")}
                    onViewProfile={() => setPreviewing(person)}
                  />
                );
              })}
            </ResponsiveGrid>
            <LoadMore
              hasMore={cursor !== null}
              loading={loadingMore}
              error={loadError}
              onLoadMore={() => void loadMore()}
              shown={people.length}
              noun="person"
            />
          </>
        )}
      </div>

      <MatchDialog match={newMatch} onClose={() => setNewMatch(null)} />
      <PersonModal
        person={previewing}
        busy={previewing ? actions.busy.has(previewing.id) : false}
        onClose={() => setPreviewing(null)}
        onDecide={(person, action) => void decide(person, action)}
      />
      <FilterModal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter people"
        description="Filters only match details people chose to show on their profile. They don't rank anyone."
        defs={ROOMMATE_FILTERS}
        values={filters}
        dynamicOptions={dynamicOptions}
        onApply={(values) => {
          setFiltersOpen(false);
          apply(values);
        }}
      />
    </PageContainer>
  );
}

/** Shown instead of discovery when the viewer has no profile yet. */
export function NeedsProfile() {
  return (
    <PageContainer>
      <PageHeader title="Discover roommates" />
      <EmptyState
        className="mt-6"
        icon={<UserRoundPlus />}
        size="page"
        headingLevel="h2"
        title="Create your profile first"
        description="People you're interested in need to be able to see who you are, so discovery starts with your profile. It takes a couple of minutes."
        action={<ButtonLink href="/profile/setup">Create your profile</ButtonLink>}
      />
    </PageContainer>
  );
}
