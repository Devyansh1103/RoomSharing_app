"use client";

import { ClipboardCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { postJson } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { formatDate, formatDayAndTime } from "@/lib/format";
import { verificationMeta } from "@/lib/labels";
import { CONSENT_VERSIONS, PROPERTY_CONSENT } from "@/lib/verification/catalog";
import type { ListingCheckView } from "@/lib/verification/types";
import { CheckStatusBadge, ConsentDialog } from "./shared";

const BLOCKED_TEXT: Record<NonNullable<ListingCheckView["blockedBy"]>, string | null> = {
  "listing-not-live": "You can ask for a review once the listing is live.",
  "email-not-verified": "Confirm your email address first, then you can ask for a review.",
  "in-progress": null,
  verified: null,
};

/**
 * The listing's review, on its owner's page (Phase 12). Private to the owner: the reviewer's note
 * appears here and nowhere else.
 */
export function ListingVerificationCard({ initial }: { initial: ListingCheckView }) {
  const toast = useToast();
  const [check, setCheck] = useState(initial);
  const [consentOpen, setConsentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/listings/${check.listingId}/verification`;

  const call = async (url: string, body: unknown, done: string) => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ check: ListingCheckView }>(url, body);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    setCheck(result.data.check);
    toast({ tone: "success", title: done });
    return true;
  };

  const blockedText = check.blockedBy ? BLOCKED_TEXT[check.blockedBy] : null;
  return (
    <Card className="p-4 sm:p-5" role="region" aria-labelledby="listing-review-title">
      <div className="flex items-start justify-between gap-2">
        <h2
          id="listing-review-title"
          className="flex items-center gap-2 text-subheading font-semibold text-ink"
        >
          <ClipboardCheck aria-hidden="true" className="size-4.5 text-primary-700" />
          Listing review
        </h2>
        <CheckStatusBadge status={check.status} />
      </div>
      <p className="mt-1 text-body-sm text-ink-muted">
        {check.status === "VERIFIED"
          ? `Reviewed${check.verifiedAt ? ` on ${formatDate(check.verifiedAt.slice(0, 10), true)}` : ""}. Members see “Listing reviewed” and the date.`
          : check.status === "PENDING"
            ? `Requested${check.submittedAt ? ` ${formatDayAndTime(check.submittedAt)}` : ""}. A reviewer will look at it soon.`
            : check.status === "IN_REVIEW"
              ? "A reviewer is looking at it now."
              : check.status === "REJECTED"
                ? "The review wasn't approved. Make the changes below, then ask again."
                : check.reason === "listing-edited"
                  ? "The review ended because the listing was edited. You can ask again."
                  : "Optional. Our team checks the listing's details for clarity and consistency."}
      </p>
      {check.status === "REJECTED" && check.decisionNote && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-warning-50 px-3 py-2 text-caption text-warning-700">
          <TriangleAlert aria-hidden="true" className="mt-px size-4 shrink-0" />
          <span>
            <strong className="font-semibold">Reviewer&apos;s note (only you see this):</strong>{" "}
            {check.decisionNote}
          </span>
        </p>
      )}
      {blockedText && (
        <p className="mt-3 text-caption text-ink-muted">
          {blockedText}{" "}
          {check.blockedBy === "email-not-verified" && (
            <ButtonLink href="/settings/verification" variant="ghost" size="sm" className="-ml-1">
              Confirm email
            </ButtonLink>
          )}
        </p>
      )}
      {error && (
        <FormAlert tone="error" className="mt-3">
          {error}
        </FormAlert>
      )}
      <div className="mt-3 flex flex-col gap-2">
        {check.canRequest && (
          <Button
            variant="secondary"
            fullWidth
            disabled={busy}
            onClick={() => setConsentOpen(true)}
          >
            Ask for a review
          </Button>
        )}
        {(check.status === "PENDING" || check.status === "IN_REVIEW") && (
          <Button
            variant="ghost"
            fullWidth
            disabled={busy}
            onClick={() => void call(`${base}/cancel`, {}, "Review request withdrawn")}
          >
            Withdraw request
          </Button>
        )}
        {check.status === "VERIFIED" && (
          <Button
            variant="ghost"
            fullWidth
            disabled={busy}
            onClick={() => void call(`${base}/cancel`, {}, "Review removed")}
          >
            Remove the review badge
          </Button>
        )}
      </div>
      <p className="mt-3 text-caption text-ink-muted">{verificationMeta.property.limitation}</p>
      <ConsentDialog
        open={consentOpen}
        consent={PROPERTY_CONSENT}
        busy={busy}
        error={error}
        onClose={() => setConsentOpen(false)}
        onAgree={async () => {
          const ok = await call(
            base,
            { consent: true, consentVersion: CONSENT_VERSIONS.PROPERTY },
            "Review requested",
          );
          if (ok) setConsentOpen(false);
        }}
      />
    </Card>
  );
}
