"use client";

import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CircleHelp,
  HeartOff,
  MessageCircle,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";
import { CompatibilityRing } from "@/components/product/compatibility";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { postJson } from "@/features/auth/api-client";
import {
  PublicProfileDetails,
  toCardData,
} from "@/features/profile/components/public-profile-preview";
import type { CategoryStatus, CompatibilitySummary } from "@/lib/compatibility";
import type { MatchDetail } from "@/lib/matching/types";
import { matchedOn } from "./matches-view";

const STATUS: Record<CategoryStatus, { label: string; tone: BadgeTone }> = {
  aligned: { label: "Lines up", tone: "success" },
  partial: { label: "Partly", tone: "info" },
  different: { label: "Worth discussing", tone: "warning" },
  insufficient: { label: "Not enough info", tone: "neutral" },
};

/** One match: the other person as a match sees them, the explained estimate, and unmatch. */
export function MatchDetailView({ match }: { match: MatchDetail }) {
  const { counterpart } = match;
  const name = counterpart.available
    ? counterpart.person.profile.displayName.split(" ")[0]
    : "this member";
  const [confirming, setConfirming] = useState(false);

  return (
    <PageContainer>
      <Link
        href="/matches"
        className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-700 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Back to matches
      </Link>

      {!counterpart.available ? (
        <div className="mt-4 flex max-w-xl flex-col gap-4">
          <h1 className="font-display text-title font-semibold text-ink">Member unavailable</h1>
          <Card className="p-5">
            <p className="text-body-sm text-ink-muted">
              This person has hidden their profile or their account isn&apos;t active right now, so
              their details and your compatibility aren&apos;t shown. Matched{" "}
              {matchedOn(match.matchedAt)}.
            </p>
          </Card>
          <div>
            <Button
              variant="secondary"
              leadingIcon={<HeartOff aria-hidden="true" className="size-4" />}
              onClick={() => setConfirming(true)}
            >
              Unmatch
            </Button>
          </div>
        </div>
      ) : (
        <>
          <h1 className="mt-4 font-display text-title font-semibold text-ink md:text-title-lg">
            You and {counterpart.person.profile.displayName}
          </h1>
          <p className="mt-1 text-body-sm text-ink-muted">
            You matched {matchedOn(match.matchedAt)} — you&apos;re both interested.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] md:items-start">
            <div className="flex flex-col gap-3">
              <RoommateProfileCard
                profile={toCardData(counterpart.person.profile)}
                variant="feature"
                hideCompatibility
                headingLevel="h2"
              />
              <Card className="flex flex-col gap-3 p-4">
                <MessageButton matchId={match.id} name={name} />
                <p className="text-caption text-ink-muted">
                  Only the two of you can read your conversation. Contact details are never shared
                  for you — share them only when you&apos;re ready.
                </p>
                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={<HeartOff aria-hidden="true" className="size-4" />}
                    onClick={() => setConfirming(true)}
                  >
                    Unmatch {name}
                  </Button>
                </div>
              </Card>
            </div>
            <div className="flex flex-col gap-4">
              {match.compatibility && (
                <CompatibilityPanel compatibility={match.compatibility} name={name} />
              )}
              <PublicProfileDetails profile={counterpart.person.profile} headingLevel="h2" />
              {counterpart.person.lifestyle.items.length > 0 && (
                <Card className="p-5">
                  <h2 className="text-subheading font-semibold text-ink">Lifestyle</h2>
                  <dl className="mt-3 flex flex-col gap-3">
                    {counterpart.person.lifestyle.items.map((item) => (
                      <div key={item.key}>
                        <dt className="text-label font-semibold text-ink">{item.question}</dt>
                        <dd className="mt-0.5 text-body-sm text-ink-muted">{item.answer}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
              )}
              <p className="text-caption text-ink-muted">
                Shown to you because you matched: what {name} chose to show on their profile or to
                matches. Never shown: answers they kept to themselves, how much things matter to
                them, email, phone number, exact address or account details.
              </p>
            </div>
          </div>
        </>
      )}
      <UnmatchDialog
        open={confirming}
        matchId={match.id}
        name={name}
        onClose={() => setConfirming(false)}
      />
    </PageContainer>
  );
}

export function CompatibilityPanel({
  compatibility,
  name,
}: {
  compatibility: CompatibilitySummary;
  name: string;
}) {
  const { score, coverage, categories } = compatibility;
  return (
    <Card className="p-5">
      <h2 className="text-subheading font-semibold text-ink">How your preferences line up</h2>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {score !== null ? (
          <CompatibilityRing
            estimate={{ score, highlights: [], differences: [], isSample: false }}
          />
        ) : (
          <Badge tone="neutral" size="md">
            Not enough shared to estimate yet
          </Badge>
        )}
        <p className="text-caption text-ink-muted">
          Based on {coverage}% of what we compare. Topics without enough shared information are left
          out — they don&apos;t count against either of you.
        </p>
      </div>
      <ul className="mt-5 flex flex-col divide-y divide-line">
        {categories.map((category) => {
          const status = STATUS[category.status];
          return (
            <li key={category.key} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-label font-semibold text-ink">
                  {category.label}
                  <span className="ml-1.5 font-normal text-ink-muted">
                    · {category.weight}% of the estimate
                  </span>
                </h3>
                <Badge tone={status.tone}>{status.label}</Badge>
              </div>
              <ul className="mt-2 flex flex-col gap-1.5">
                {category.positives.map((text) => (
                  <li key={text} className="flex items-start gap-2 text-body-sm text-ink">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-600" />
                    <span>
                      <span className="sr-only">Lines up: </span>
                      {text}
                    </span>
                  </li>
                ))}
                {category.differences.map((text) => (
                  <li key={text} className="flex items-start gap-2 text-body-sm text-ink">
                    <ArrowLeftRight
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-warning-600"
                    />
                    <span>
                      <span className="sr-only">Worth discussing: </span>
                      {text}
                    </span>
                  </li>
                ))}
                {category.missing.map((text) => (
                  <li key={text} className="flex items-start gap-2 text-body-sm text-ink-muted">
                    <CircleHelp aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    <span>
                      <span className="sr-only">Not compared: </span>
                      {text}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-caption text-ink-muted">
        An estimate from the preferences you and {name} share, not a guarantee. Differences are
        things to talk about, not deal-breakers. Private answers and how much things matter to each
        of you are never shown.
      </p>
    </Card>
  );
}

function UnmatchDialog({
  open,
  matchId,
  name,
  onClose,
}: {
  open: boolean;
  matchId: string;
  name: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const result = await postJson(`/api/matches/${matchId}/unmatch`);
    // 404: already unmatched (by either of you) — the outcome is the same.
    if (result.ok || result.status === 404) {
      toast({ title: "Unmatched", description: "You won't see each other in Matches any more." });
      router.push("/matches");
      router.refresh();
      return;
    }
    setBusy(false);
    setError(result.message);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) {
          setError(null);
          onClose();
        }
      }}
      title={`Unmatch ${name}?`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirm()} disabled={busy}>
            {busy ? "Unmatching…" : "Unmatch"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-body-sm text-ink-muted">
        <p>
          The match disappears for both of you, and you won&apos;t see each other in discovery
          again. They aren&apos;t sent a notification.
        </p>
        <p>
          If you&apos;ve been messaging, the conversation ends: neither of you can send new
          messages, and the earlier messages stay readable for both of you.
        </p>
        <p>
          If you change your mind later, you can bring back people you passed on in discovery and
          say you&apos;re interested again.
        </p>
        {error && (
          <p role="alert" className="font-medium text-danger-700">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

/** Shown for an unknown match id, someone else's match, or one that has ended. */
export function MatchUnavailable() {
  return (
    <PageContainer>
      <h1 className="sr-only">Match</h1>
      <EmptyState
        className="mt-6"
        icon={<UserX />}
        size="page"
        headingLevel="h2"
        title="This match isn't available"
        description="It may have ended, or the link may be wrong."
        action={<ButtonLink href="/matches">Go to your matches</ButtonLink>}
      />
    </PageContainer>
  );
}

/**
 * Opens the conversation for this match (creating it on first use), then goes to it. Only a
 * mutual, active match has this button; the server checks that again.
 */
function MessageButton({ matchId, name }: { matchId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ conversationId: string; created: boolean }>(
      `/api/matches/${matchId}/conversation`,
    );
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    router.push(`/messages/${result.data.conversationId}`);
  };

  return (
    <div>
      <Button
        fullWidth
        leadingIcon={<MessageCircle aria-hidden="true" className="size-4" />}
        onClick={() => void open()}
        disabled={busy}
      >
        {busy ? "Opening…" : `Message ${name}`}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-caption font-medium text-danger-700">
          {error}
        </p>
      )}
    </div>
  );
}
