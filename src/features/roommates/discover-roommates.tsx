"use client";

import { Heart, Search, SlidersHorizontal, Undo2, UsersRound, X } from "lucide-react";
import { useMemo, useState } from "react";
import { DemoNotice } from "@/components/feedback/preview-notices";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader, ResponsiveGrid } from "@/components/layout/page";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Checkbox, Input, RadioGroup, Select } from "@/components/ui/form-controls";
import { IconButton } from "@/components/ui/icon-button";
import { Modal } from "@/components/ui/modal";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { demoRoommates } from "@/data/demo";
import { useDemoSession, type RoommateDecision } from "@/features/demo-session/demo-session";
import { occupationCategoryLabel } from "@/lib/labels";
import type { OccupationCategory, RoommateProfile } from "@/types/domain";
import { useProfilePreview } from "./profile-preview";
import { SwipeDeck } from "./swipe-deck";

interface Filters {
  locality: string;
  maxBudget: string;
  occupation: "any" | OccupationCategory;
  nonSmokingOnly: boolean;
}

const defaultFilters: Filters = {
  locality: "any",
  maxBudget: "any",
  occupation: "any",
  nonSmokingOnly: false,
};

const allLocalities = Array.from(
  new Set(demoRoommates.flatMap((person) => person.preferredLocalities.map((l) => l.name))),
).sort();

/* Simple client-side filtering of SAMPLE data so the controls can be evaluated.
   It is not the discovery engine (KB §9) and does not rank anyone. */
function applyFilters(
  people: RoommateProfile[],
  filters: Filters,
  query: string,
): RoommateProfile[] {
  const q = query.trim().toLowerCase();
  return people.filter((person) => {
    if (
      filters.locality !== "any" &&
      !person.preferredLocalities.some((l) => l.name === filters.locality)
    ) {
      return false;
    }
    if (
      filters.maxBudget !== "any" &&
      person.budget.min.amountMinor > Number(filters.maxBudget) * 100
    ) {
      return false;
    }
    if (filters.occupation !== "any" && person.occupation.category !== filters.occupation)
      return false;
    if (filters.nonSmokingOnly && person.lifestyle.smoking !== "no") return false;
    if (q) {
      const haystack = [
        person.displayName,
        person.occupation.title,
        ...person.interests,
        ...person.preferredLocalities.map((l) => l.name),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function countActive(filters: Filters): number {
  return (
    Number(filters.locality !== "any") +
    Number(filters.maxBudget !== "any") +
    Number(filters.occupation !== "any") +
    Number(filters.nonSmokingOnly)
  );
}

export function DiscoverRoommates() {
  const { decisions, decide, undoDecision } = useDemoSession();
  const toast = useToast();
  const [view, setView] = useState<"deck" | "grid">("deck");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const record = (profile: RoommateProfile, decision: RoommateDecision) => {
    decide(profile.id, decision);
    toast(
      decision === "interested"
        ? {
            tone: "success",
            title: `You're interested in ${profile.displayName.split(" ")[0]}`,
            description: "If they're interested too, you'll match. Preview only — not saved.",
          }
        : { title: "Marked as not for me", description: "Preview only — not saved." },
    );
  };

  const preview = useProfilePreview({
    onInterested: (profile) => record(profile, "interested"),
    onPass: (profile) => record(profile, "passed"),
  });

  const visible = useMemo(() => applyFilters(demoRoommates, filters, query), [filters, query]);
  const queue = visible.filter((person) => !decisions[person.id]);
  const decided = demoRoommates.filter((person) => decisions[person.id]);
  const activeCount = countActive(filters);

  const noResults = (
    <EmptyState
      icon={<Search />}
      title="No one matches these filters"
      description="Try a wider budget or another area. Filters apply to sample profiles only."
      action={
        <Button
          variant="secondary"
          onClick={() => {
            setFilters(defaultFilters);
            setQuery("");
          }}
        >
          Clear filters
        </Button>
      }
    />
  );

  return (
    <PageContainer>
      <PageHeader
        title="Discover roommates"
        description="People looking to share a home. See what lines up, then decide: interested, or not for you."
        actions={
          <Button
            variant="secondary"
            leadingIcon={<SlidersHorizontal aria-hidden="true" className="size-4" />}
            onClick={() => setFiltersOpen(true)}
          >
            Filters{activeCount > 0 && ` (${activeCount})`}
          </Button>
        }
      />
      <DemoNotice className="mt-4" />

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <label htmlFor="roommate-search" className="sr-only">
            Search people by area, interest or occupation
          </label>
          <Input
            id="roommate-search"
            type="search"
            placeholder="Search by area, interest or occupation"
            leadingIcon={<Search />}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <SegmentedControl
          label="Discovery view"
          value={view}
          onChange={setView}
          options={[
            { value: "deck", label: "One at a time" },
            { value: "grid", label: "Browse all", count: visible.length },
          ]}
        />
      </div>

      <div className="mt-6">
        {visible.length === 0 ? (
          noResults
        ) : view === "deck" ? (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:gap-10">
            <SwipeDeck
              queue={queue}
              total={visible.length}
              onDecide={record}
              onViewProfile={preview.open}
              onStartOver={() => visible.forEach((person) => undoDecision(person.id))}
              onBrowseAll={() => setView("grid")}
            />
            <aside aria-labelledby="session-choices" className="space-y-4">
              <Card className="p-5">
                <h2 id="session-choices" className="text-subheading font-semibold text-ink">
                  Your choices this session
                </h2>
                <p className="mt-0.5 text-caption text-ink-muted">
                  Cleared when you reload — nothing is saved.
                </p>
                {decided.length === 0 ? (
                  <p className="mt-4 text-body-sm text-ink-muted">
                    People you mark as interested or not for you will appear here, so you can undo.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-line">
                    {decided.map((person) => (
                      <li key={person.id} className="flex items-center gap-3 py-2.5">
                        <Avatar name={person.displayName} tone={person.portraitTone} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-body-sm font-medium text-ink">
                            {person.displayName}
                          </p>
                          <p className="flex items-center gap-1 text-caption text-ink-muted">
                            {decisions[person.id] === "interested" ? (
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
                        <IconButton
                          label={`Undo choice for ${person.displayName}`}
                          icon={<Undo2 />}
                          size="sm"
                          onClick={() => undoDecision(person.id)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card tone="sage" className="p-5">
                <h2 className="text-subheading font-semibold text-ink">How matching works</h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-body-sm text-ink-muted">
                  <li>You match only when you&apos;re both interested — then you can chat.</li>
                  <li>
                    The fit estimate weighs budget, area, lifestyle, interests, room preferences and
                    timing. It&apos;s a guide, not a guarantee.
                  </li>
                  <li>Differences are shown as things to talk about, not deal-breakers.</li>
                </ul>
              </Card>
            </aside>
          </div>
        ) : (
          <ResponsiveGrid>
            {visible.map((person) => (
              <RoommateProfileCard
                key={person.id}
                profile={person}
                decision={decisions[person.id]}
                onPass={() =>
                  decisions[person.id] === "passed"
                    ? undoDecision(person.id)
                    : record(person, "passed")
                }
                onInterested={() =>
                  decisions[person.id] === "interested"
                    ? undoDecision(person.id)
                    : record(person, "interested")
                }
                onViewProfile={() => preview.open(person)}
              />
            ))}
          </ResponsiveGrid>
        )}
      </div>

      {preview.modal}
      <FiltersModal
        open={filtersOpen}
        initial={filters}
        onClose={() => setFiltersOpen(false)}
        onApply={(next) => {
          setFilters(next);
          setFiltersOpen(false);
        }}
      />
    </PageContainer>
  );
}

function FiltersModal({
  open,
  initial,
  onClose,
  onApply,
}: {
  open: boolean;
  initial: Filters;
  onClose: () => void;
  onApply: (filters: Filters) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  // Re-sync the draft when the applied filters change (e.g. "Clear filters" elsewhere).
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setDraft(initial);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Filter people"
      description="Filters narrow the sample profiles shown here. They don't rank anyone."
      footer={
        <>
          <Button variant="ghost" onClick={() => setDraft(defaultFilters)}>
            Reset
          </Button>
          <Button onClick={() => onApply(draft)}>Show results</Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field id="filter-locality" label="Preferred area">
          <Select
            id="filter-locality"
            value={draft.locality}
            onChange={(event) => setDraft({ ...draft, locality: event.target.value })}
            options={[
              { value: "any", label: "Any area" },
              ...allLocalities.map((name) => ({ value: name, label: name })),
            ]}
          />
        </Field>
        <Field id="filter-budget" label="Your maximum budget" helper="Per person, per month.">
          <Select
            id="filter-budget"
            value={draft.maxBudget}
            aria-describedby="filter-budget-helper"
            onChange={(event) => setDraft({ ...draft, maxBudget: event.target.value })}
            options={[
              { value: "any", label: "Any budget" },
              { value: "10000", label: "Up to ₹10,000" },
              { value: "15000", label: "Up to ₹15,000" },
              { value: "20000", label: "Up to ₹20,000" },
            ]}
          />
        </Field>
        <RadioGroup
          name="filter-occupation"
          legend="Occupation"
          value={draft.occupation}
          onChange={(value) => setDraft({ ...draft, occupation: value as Filters["occupation"] })}
          options={[
            { value: "any", label: "Anyone" },
            { value: "student", label: occupationCategoryLabel.student },
            { value: "working_professional", label: occupationCategoryLabel.working_professional },
            { value: "relocating", label: occupationCategoryLabel.relocating },
          ]}
        />
        <Checkbox
          label="Non-smokers only"
          description="Hide people who smoke, including outside."
          checked={draft.nonSmokingOnly}
          onChange={(event) => setDraft({ ...draft, nonSmokingOnly: event.target.checked })}
        />
        <p className="flex items-start gap-2 text-caption text-ink-muted">
          <UsersRound aria-hidden="true" className="mt-px size-4 shrink-0" />
          More filters (move-in date, lifestyle and room preferences) arrive with real discovery.
        </p>
      </div>
    </Modal>
  );
}
