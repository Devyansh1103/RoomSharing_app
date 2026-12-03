"use client";

import { ArrowLeft, Heart, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageContainer } from "@/components/layout/page";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import {
  PublicProfileDetails,
  toCardData,
} from "@/features/profile/components/public-profile-preview";
import { MatchDialog, type NewMatch } from "@/features/matches/match-dialog";
import type { RoommateActionValue, RoommateDetail } from "@/lib/discovery/types";
import { firstName, useRoommateActions } from "./use-roommate-actions";

/** A discovery candidate's public profile page, with the viewer's own decision and undo. */
export function RoommateDetailView({ detail }: { detail: RoommateDetail }) {
  const { profile } = detail;
  const toast = useToast();
  const actions = useRoommateActions();
  const [action, setAction] = useState<RoommateActionValue | null>(detail.action);
  const [gone, setGone] = useState(false);
  const [newMatch, setNewMatch] = useState<NewMatch | null>(null);
  const busy = actions.busy.has(profile.id);
  const name = firstName(profile.displayName);

  const choose = async (next: RoommateActionValue | null) => {
    const outcome = next ? await actions.decide(profile.id, next) : await actions.undo(profile.id);
    if (!outcome) return;
    if (!outcome.ok) {
      if (outcome.gone) setGone(true);
      toast({ title: "Your choice wasn't saved", description: outcome.message });
      return;
    }
    setAction(next);
    if (outcome.match?.isNew) {
      setNewMatch({ id: outcome.match.id, person: profile });
      return;
    }
    toast(
      outcome.match
        ? { tone: "success", title: `You're already matched with ${name}` }
        : next === "LIKE"
          ? {
              tone: "success",
              title: `Interest in ${name} saved`,
              description: "It stays private unless they're interested in you too.",
            }
          : next === "PASS"
            ? { title: `Passed on ${name}` }
            : { title: "Choice undone" },
    );
  };

  return (
    <PageContainer>
      <Link
        href="/discover/roommates"
        className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-700 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Back to discovery
      </Link>
      <h1 className="sr-only">{profile.displayName}&apos;s profile</h1>

      <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] md:items-start">
        <div className="flex flex-col gap-3">
          <RoommateProfileCard
            profile={toCardData(profile)}
            variant="feature"
            hideCompatibility
            headingLevel="h2"
            decision={action === "LIKE" ? "interested" : action === "PASS" ? "passed" : undefined}
          />
          <Card className="flex flex-col gap-3 p-4" aria-live="polite">
            {gone ? (
              <p className="text-body-sm text-ink-muted">
                {name} isn&apos;t in discovery any more.
              </p>
            ) : action === null ? (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  disabled={busy}
                  leadingIcon={<X aria-hidden="true" className="size-4" />}
                  onClick={() => void choose("PASS")}
                >
                  Not for me
                </Button>
                <Button
                  variant="accent"
                  disabled={busy}
                  leadingIcon={<Heart aria-hidden="true" className="size-4" />}
                  onClick={() => void choose("LIKE")}
                >
                  Interested
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone={action === "LIKE" ? "coral" : "neutral"} size="md">
                  {action === "LIKE" ? "You're interested" : "You passed"}
                </Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  leadingIcon={<Undo2 aria-hidden="true" className="size-4" />}
                  onClick={() => void choose(null)}
                >
                  Undo
                </Button>
              </div>
            )}
            <p className="text-caption text-ink-muted">
              Your choice is private. If you&apos;re both interested, it&apos;s a match.
            </p>
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <PublicProfileDetails profile={profile} headingLevel="h2" />
          {profile.detailsRestricted && (
            <Card tone="sage" className="p-5">
              <p className="text-body-sm text-ink-muted">
                {name} shares a limited profile, so their bio, housing and lifestyle details
                aren&apos;t shown.
              </p>
            </Card>
          )}
          <p className="text-caption text-ink-muted">
            Never shown: email, phone number, exact address or account details.
          </p>
        </div>
      </div>
      <MatchDialog match={newMatch} onClose={() => setNewMatch(null)} />
    </PageContainer>
  );
}
