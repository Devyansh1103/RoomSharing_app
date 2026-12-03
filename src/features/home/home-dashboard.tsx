"use client";

import { ArrowRight, BedDouble, HeartHandshake, ShieldCheck, UsersRound } from "lucide-react";
import Link from "next/link";
import { DemoNotice } from "@/components/feedback/preview-notices";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader, SectionHeader } from "@/components/layout/page";
import { listingCardFromDemo, PropertyListingCard } from "@/components/product/listing-card";
import { ProfileCompletion } from "@/components/product/profile-completion";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { demoListings } from "@/data/demo";
import { useSession } from "@/features/auth/session-provider";
import { useDemoSession } from "@/features/demo-session/demo-session";
import { matchedOn } from "@/features/matches/matches-view";
import { useListingPreviews } from "@/features/rooms/listing-previews";
import type { MatchListItem } from "@/lib/matching/types";

export function HomeDashboard({ recentMatches }: { recentMatches: MatchListItem[] }) {
  const { persona, setPersona } = useDemoSession();
  const previews = useListingPreviews();
  const isNew = persona === "new";
  const { user, profile } = useSession();
  const firstName = profile?.displayName ?? user.fullName.split(" ")[0];
  const suggested = demoListings.slice(0, 2);

  return (
    <PageContainer>
      <PageHeader
        title={isNew ? `Welcome, ${firstName}` : `Welcome back, ${firstName}`}
        description={
          isNew
            ? "Let's get you set up. A complete profile helps people understand how you live."
            : "Here's what's new since your last visit."
        }
      />
      <DemoNotice className="mt-4">
        You&apos;re previewing as {isNew ? "a brand-new user" : "a returning user"}.{" "}
        <button
          type="button"
          onClick={() => setPersona(isNew ? "returning" : "new")}
          className="font-semibold underline underline-offset-2 hover:no-underline"
        >
          Switch to {isNew ? "returning user" : "new user"}
        </button>
      </DemoNotice>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-10">
          {/* Discovery shortcuts — people and rooms are separate paths. */}
          <section aria-labelledby="discover-heading">
            <SectionHeader id="discover-heading" title="Start discovering" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Link
                href="/discover/roommates"
                className="group flex flex-col rounded-xl border border-coral-200 bg-coral-50 p-5 transition-colors hover:border-coral-400"
              >
                <span className="inline-flex size-11 items-center justify-center rounded-full bg-coral-100 text-coral-700">
                  <UsersRound aria-hidden="true" className="size-5" />
                </span>
                <span className="mt-4 text-subheading font-semibold text-ink">Find roommates</span>
                <span className="mt-1 text-body-sm text-ink-muted">
                  People looking to share a home. Like or pass, one at a time.
                </span>
                <span className="mt-4 inline-flex items-center gap-1 text-label font-semibold text-coral-700">
                  Browse people
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </Link>
              <Link
                href="/discover/rooms"
                className="group flex flex-col rounded-xl border border-primary-200 bg-primary-50 p-5 transition-colors hover:border-primary-400"
              >
                <span className="inline-flex size-11 items-center justify-center rounded-full bg-primary-100 text-primary-700">
                  <BedDouble aria-hidden="true" className="size-5" />
                </span>
                <span className="mt-4 text-subheading font-semibold text-ink">Find a room</span>
                <span className="mt-1 text-body-sm text-ink-muted">
                  Rooms and flats from members, with the rent basis spelled out.
                </span>
                <span className="mt-4 inline-flex items-center gap-1 text-label font-semibold text-primary-700">
                  Browse rooms
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </Link>
            </div>
          </section>

          <section aria-labelledby="matches-heading">
            <SectionHeader
              id="matches-heading"
              title="Recent matches"
              link={
                recentMatches.length > 0 ? { href: "/matches", label: "All matches" } : undefined
              }
            />
            {recentMatches.length === 0 ? (
              <EmptyState
                icon={<HeartHandshake />}
                title="No matches yet"
                description="When you and someone else are both interested in each other, it's a match and they'll show up here."
                action={<ButtonLink href="/discover/roommates">Discover roommates</ButtonLink>}
              />
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {recentMatches.map((match) => {
                  const profile = match.counterpart.profile;
                  return (
                    <li key={match.id} className="flex items-center gap-3 px-4 py-3">
                      <Avatar
                        name={profile?.displayName ?? "Unavailable"}
                        src={profile?.photo?.url}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-body-sm font-semibold text-ink">
                          {profile?.displayName ?? "Member unavailable"}
                        </p>
                        <p className="truncate text-caption text-ink-muted">
                          Matched {matchedOn(match.matchedAt)}
                          {match.counterpart.compatibility?.score != null &&
                            ` · about ${match.counterpart.compatibility.score}% estimated fit`}
                        </p>
                      </div>
                      <Link
                        href={`/matches/${match.id}`}
                        className="shrink-0 rounded-md px-2 py-1 text-label font-semibold text-primary-700 hover:bg-primary-50"
                      >
                        View
                        <span className="sr-only">
                          {" "}
                          match with {profile?.displayName ?? "this member"}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="rooms-heading">
            <SectionHeader
              id="rooms-heading"
              title="Rooms you might like"
              description="Sample suggestions — real suggestions will use your housing preferences."
              link={{ href: "/discover/rooms", label: "All rooms" }}
            />
            <div className="grid gap-4 md:grid-cols-2">
              {suggested.map((listing) => (
                <PropertyListingCard
                  key={listing.id}
                  listing={listingCardFromDemo(listing)}
                  {...previews.cardProps(listing)}
                />
              ))}
            </div>
          </section>
        </div>

        <aside className="space-y-4" aria-label="Your progress">
          <Card className="p-5">
            <h2 className="mb-4 text-subheading font-semibold text-ink">Your profile</h2>
            {profile ? (
              <>
                <ProfileCompletion steps={profile.completion.items} singleColumn />
                <ButtonLink href="/profile" variant="soft" fullWidth className="mt-5">
                  Go to my profile
                </ButtonLink>
              </>
            ) : (
              <>
                <p className="text-body-sm text-ink-muted">
                  Create your profile so others can get to know you. It only takes a few minutes.
                </p>
                <ButtonLink href="/profile/setup" fullWidth className="mt-5">
                  Create your profile
                </ButtonLink>
              </>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-subheading font-semibold text-ink">Recommended next</h2>
            <ul className="mt-3 space-y-3">
              {(isNew
                ? [
                    {
                      title: "Answer the lifestyle questions",
                      body: "Sleep, cleanliness, guests and more.",
                      href: "/profile",
                    },
                    {
                      title: "Set your budget and areas",
                      body: "So rooms and people fit what you need.",
                      href: "/profile",
                    },
                    {
                      title: "Review your privacy settings",
                      body: "Choose what shows in discovery.",
                      href: "/settings",
                    },
                  ]
                : [
                    {
                      title: "Catch up on your messages",
                      body: "Chat with the people you've matched with.",
                      href: "/messages",
                    },
                    {
                      title: "Say hello to a new match",
                      body: "Open a match and send the first message.",
                      href: "/matches",
                    },
                    {
                      title: "Check your room inquiries",
                      body: "See who has asked about your listings.",
                      href: "/inquiries/received",
                    },
                  ]
              ).map((item) => (
                <li key={item.title}>
                  <Link
                    href={item.href}
                    className="group block rounded-lg p-2 -m-2 hover:bg-surface-muted"
                  >
                    <span className="flex items-center justify-between gap-2 text-body-sm font-semibold text-ink">
                      {item.title}
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-ink-subtle group-hover:text-ink"
                      />
                    </span>
                    <span className="block text-caption text-ink-muted">{item.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card tone="sage" className="p-5">
            <h2 className="flex items-center gap-2 text-subheading font-semibold text-ink">
              <ShieldCheck aria-hidden="true" className="size-5 text-sage-600" />
              Safety reminder
            </h2>
            <p className="mt-1.5 text-body-sm text-ink-muted">
              Meet in a public place first and tell someone you trust. Never pay a deposit before
              seeing the room.
            </p>
          </Card>
        </aside>
      </div>
      {previews.modals}
    </PageContainer>
  );
}
