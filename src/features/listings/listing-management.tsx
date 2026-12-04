"use client";

import { ArrowLeft, CircleAlert, Pencil, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ListingStatusBadge } from "@/components/product/details";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormAlert } from "@/features/auth/form-alert";
import { Spinner } from "@/features/auth/spinner";
import { formatDayAndTime } from "@/lib/format";
import { FIELD_SECTION, SECTIONS, STATUS_META } from "@/lib/listings/catalog";
import type { OwnerListing } from "@/lib/listings/types";
import { buildPublicListing } from "@/lib/listings/values";
import {
  commandIcon,
  commandLabel,
  useListingCommands,
  type ListingCommand,
} from "./listing-actions";
import { ListingVerificationCard } from "@/features/verification/listing-verification-card";
import type { ListingCheckView } from "@/lib/verification/types";
import { PublicListingView } from "./public-listing-view";

/** What each status means for the owner, in plain words. */
const NEXT_STEP: Record<OwnerListing["status"], string> = {
  DRAFT: "Finish the details and photos, then submit it for review.",
  PENDING_REVIEW:
    "We're checking it before it's shown to members. You can withdraw it if you need to change something.",
  ACTIVE:
    "Members can see it. Confirm it's still available from time to time, or pause it if you need a break.",
  PAUSED: "It's hidden from members. Resume it when you're ready.",
  REJECTED: "Edit it to fix what the review found, then submit it again.",
  ARCHIVED: "It's hidden and can't be edited. Move it back to drafts to use it again.",
};

/**
 * One listing, for its owner: where it stands, what can be done next, and a preview of
 * what members see. Private details (status history, review notes) are clearly separated
 * from the public preview.
 */
export function ListingManagement({
  initial,
  verification,
}: {
  initial: OwnerListing;
  /** Phase 12: the listing review (owner's view); null if unavailable. */
  verification?: ListingCheckView | null;
}) {
  const router = useRouter();
  const [listing, setListing] = useState(initial);
  const commands = useListingCommands({
    onChanged: (_target, next, command) => {
      if (command === "delete") {
        router.push("/listings");
        router.refresh();
        return;
      }
      if (next) setListing(next);
      router.refresh();
    },
  });

  const title = listing.details.title?.trim() || "Untitled draft";
  const actions: ListingCommand[] = [
    ...listing.actions,
    ...(listing.deletable ? (["delete"] as const) : []),
  ];
  const approved = listing.photos.filter((p) => p.moderationStatus === "APPROVED");
  const pendingPhotos = listing.photos.filter((p) => p.moderationStatus === "PENDING").length;
  const preview = buildPublicListing({
    id: listing.id,
    currency: listing.currency,
    details: listing.details,
    photos: approved,
    provider: { displayName: listing.providerName, profileId: null },
    availabilityConfirmedOn: listing.availabilityConfirmedAt?.slice(0, 10) ?? null,
  });
  const problems = Object.entries(listing.submissionProblems);
  const busy = commands.busy === listing.id;

  const timeline: [string, string | null][] = [
    ["Created", listing.createdAt],
    ["Last updated", listing.updatedAt],
    ["Submitted for review", listing.submittedAt],
    ["First published", listing.publishedAt],
    ["Availability confirmed", listing.availabilityConfirmedAt],
    ["Paused", listing.status === "PAUSED" ? listing.pausedAt : null],
    ["Archived", listing.status === "ARCHIVED" ? listing.archivedAt : null],
  ];

  return (
    <PageContainer>
      <ButtonLink
        href="/listings"
        variant="ghost"
        size="sm"
        className="-ml-3 mb-2"
        leadingIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
      >
        My listings
      </ButtonLink>
      <PageHeader
        title={title}
        description={STATUS_META[listing.status].description}
        actions={<ListingStatusBadge status={listing.status} />}
      />

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
          <section aria-labelledby="preview-heading" className="flex flex-col gap-3">
            <div>
              <h2 id="preview-heading" className="text-heading font-semibold text-ink">
                Preview: what members see
              </h2>
              <p className="text-caption text-ink-muted">
                {listing.status === "ACTIVE"
                  ? "This is how signed-in members see your listing now."
                  : "Members can't see this listing right now. This is how it will look once it's active."}{" "}
                Only approved photos are shown
                {pendingPhotos > 0
                  ? ` — ${pendingPhotos} ${pendingPhotos === 1 ? "photo is" : "photos are"} waiting for review`
                  : ""}
                .
              </p>
            </div>
            {preview ? (
              <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                <PublicListingView listing={preview} />
              </div>
            ) : (
              <p className="rounded-xl bg-surface-muted p-4 text-body-sm text-ink-muted">
                The preview appears once the title, description, location and rent are filled in.
              </p>
            )}
          </section>
        </div>

        <aside
          aria-label="Listing status and actions"
          className="order-1 flex min-w-0 flex-col gap-4 lg:order-2"
        >
          <Card className="p-4 sm:p-5">
            <h2 className="text-subheading font-semibold text-ink">What happens next</h2>
            <p className="mt-1 text-body-sm text-ink-muted">{NEXT_STEP[listing.status]}</p>

            {listing.status === "REJECTED" && listing.rejectionReason && (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-danger-50 px-3 py-2 text-caption text-danger-700">
                <TriangleAlert aria-hidden="true" className="mt-px size-4 shrink-0" />
                <span>
                  <strong className="font-semibold">Why it wasn&apos;t approved:</strong>{" "}
                  {listing.rejectionReason}
                </span>
              </p>
            )}

            {listing.status === "DRAFT" && problems.length > 0 && (
              <div className="mt-3">
                <p className="text-label font-semibold text-ink">Still to do</p>
                <ul className="mt-1 space-y-1">
                  {problems.map(([key, message]) => (
                    <li key={key} className="flex items-start gap-2 text-caption text-ink-muted">
                      <CircleAlert
                        aria-hidden="true"
                        className="mt-px size-3.5 shrink-0 text-warning-700"
                      />
                      <span>
                        {message}{" "}
                        <span className="text-ink-subtle">
                          ({SECTIONS.find((s) => s.id === (FIELD_SECTION[key] ?? "basics"))?.title})
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {commands.error?.id === listing.id && (
              <FormAlert tone="error" className="mt-3">
                {commands.error.message}
                {commands.error.problems && (
                  <ul className="mt-1 list-disc pl-5">
                    {commands.error.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
              </FormAlert>
            )}

            <div className="mt-4 flex flex-col gap-2">
              {listing.editable && (
                <ButtonLink
                  href={`/listings/${listing.id}/edit`}
                  variant={listing.status === "DRAFT" ? "primary" : "secondary"}
                  fullWidth
                  leadingIcon={<Pencil aria-hidden="true" className="size-4" />}
                >
                  {listing.status === "DRAFT" ? "Continue editing" : "Edit listing"}
                </ButtonLink>
              )}
              {actions.map((command) => (
                <Button
                  key={command}
                  variant={
                    command === "delete"
                      ? "danger"
                      : command === "submit" || command === "resume"
                        ? "primary"
                        : "secondary"
                  }
                  fullWidth
                  disabled={busy || (command === "submit" && problems.length > 0)}
                  leadingIcon={busy ? <Spinner /> : commandIcon[command]}
                  onClick={() => commands.request({ id: listing.id, title }, command)}
                >
                  {commandLabel(command)}
                </Button>
              ))}
            </div>
          </Card>

          {verification && (
            <ListingVerificationCard
              // Fresh server data (after an edit or a refresh) replaces the card's state.
              key={`${verification.status}:${verification.submittedAt}:${verification.reviewedAt}:${verification.blockedBy}`}
              initial={verification}
            />
          )}

          <Card className="p-4 sm:p-5">
            <h2 className="text-subheading font-semibold text-ink">Private to you</h2>
            <dl className="mt-2 divide-y divide-line">
              {timeline
                .filter((entry): entry is [string, string] => entry[1] !== null)
                .map(([label, at]) => (
                  <div key={label} className="flex justify-between gap-3 py-1.5">
                    <dt className="text-caption text-ink-muted">{label}</dt>
                    <dd className="text-right text-caption font-medium text-ink">
                      {formatDayAndTime(at)}
                    </dd>
                  </div>
                ))}
              <div className="flex justify-between gap-3 py-1.5">
                <dt className="text-caption text-ink-muted">Photos</dt>
                <dd className="text-right text-caption font-medium text-ink">
                  {listing.photos.length} ({approved.length} approved)
                </dd>
              </div>
            </dl>
          </Card>
        </aside>
      </div>
      {commands.dialog}
    </PageContainer>
  );
}
