"use client";

import { ArrowLeft, CircleOff, Info, MessageSquareOff, UserX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";
import { ListingImage } from "@/components/product/listing-image";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { postJson } from "@/features/auth/api-client";
import {
  PublicProfileDetails,
  toCardData,
} from "@/features/profile/components/public-profile-preview";
import { formatDayAndTime, formatMoney } from "@/lib/format";
import { ACCEPTED_IS_NOT, statusCopy } from "@/lib/inquiries/lifecycle";
import type { InquiryListingSummary, InquiryView } from "@/lib/inquiries/types";
import { InquiryActions } from "./inquiry-actions";
import { InquiryStatusBadge } from "./inquiry-status";

/**
 * One inquiry, from the viewer's side. The sender sees the listing (while it's public), the
 * status and withdraw; the listing's owner sees the sender's public profile and the responses.
 * Neither ever sees the other's email, phone number or account details.
 */
export function InquiryDetailView({ inquiry }: { inquiry: InquiryView }) {
  const router = useRouter();
  const owner = inquiry.role === "owner";
  const marked = useRef(false);

  // Opening a new inquiry is what "viewed" means: tell the server once, then show the result.
  useEffect(() => {
    if (!owner || inquiry.status !== "PENDING" || marked.current) return;
    marked.current = true;
    void postJson(`/api/inquiries/${inquiry.id}/view`).then((result) => {
      if (result.ok) router.refresh();
    });
  }, [owner, inquiry.id, inquiry.status, router]);

  const copy = statusCopy(inquiry.role, inquiry.status);
  const title =
    inquiry.role === "owner"
      ? `Inquiry from ${inquiry.requester.available ? inquiry.requester.profile.displayName : "a member"}`
      : inquiry.listing
        ? `Your inquiry about ${inquiry.listing.title}`
        : "Your inquiry";

  return (
    <PageContainer>
      <Link
        href={owner ? "/inquiries/received" : "/inquiries/sent"}
        className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-700 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {owner ? "Back to received inquiries" : "Back to sent inquiries"}
      </Link>
      <h1 className="mt-4 font-display text-title font-semibold text-ink md:text-title-lg">
        {title}
      </h1>

      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-start">
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3 p-5" data-testid="inquiry-status">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-subheading font-semibold text-ink">Status</h2>
              <InquiryStatusBadge role={inquiry.role} status={inquiry.status} />
            </div>
            <p className="text-body-sm text-ink-muted">{copy.explanation}</p>
            <Timeline inquiry={inquiry} />
            <InquiryActions
              inquiryId={inquiry.id}
              actions={inquiry.actions}
              subject={title}
              onChanged={() => router.refresh()}
            />
          </Card>

          {inquiry.status === "ACCEPTED" && (
            <Card tone="sage" className="flex items-start gap-2 p-4">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <p className="text-body-sm text-ink">
                {ACCEPTED_IS_NOT} No contact details are shared, and messaging isn&apos;t available
                yet.
              </p>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="text-subheading font-semibold text-ink">
              {owner ? "Their message" : "Your message"}
            </h2>
            {inquiry.message ? (
              <p className="mt-2 text-body-sm whitespace-pre-line text-ink">{inquiry.message}</p>
            ) : (
              <p className="mt-2 flex items-center gap-2 text-body-sm text-ink-muted">
                <MessageSquareOff aria-hidden="true" className="size-4" />
                {owner && inquiry.role === "owner" && !inquiry.requester.available
                  ? "Not shown while this member is unavailable."
                  : "No message was included."}
              </p>
            )}
          </Card>

          {inquiry.role === "owner" && <RequesterSection inquiry={inquiry} />}
        </div>

        <div className="flex flex-col gap-4">
          <ListingCard listing={inquiry.listing} owner={owner} />
          <p className="text-caption text-ink-muted">
            {owner
              ? "You see what this member shows on their public profile. Never shown: their email, phone number, address, account details or answers they keep private. Accepting doesn't share your contact details either."
              : "The provider sees your public profile and your message. Your email and phone number aren't shared, and theirs aren't shown to you."}
          </p>
        </div>
      </div>
    </PageContainer>
  );
}

function Timeline({ inquiry }: { inquiry: InquiryView }) {
  const events = [
    { label: "Sent", at: inquiry.createdAt },
    {
      label: inquiry.role === "owner" ? "You opened it" : "Seen by the provider",
      at: inquiry.viewedAt,
    },
    {
      label: inquiry.status === "DECLINED" ? "Declined" : "Accepted",
      at: inquiry.respondedAt,
    },
    { label: "Withdrawn", at: inquiry.withdrawnAt },
    { label: "Closed", at: inquiry.closedAt },
  ].filter((event): event is { label: string; at: string } => event.at !== null);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-caption">
      {events.map((event) => (
        <div key={event.label} className="contents">
          <dt className="font-semibold text-ink">{event.label}</dt>
          <dd className="text-ink-muted">
            <time dateTime={event.at}>{formatDayAndTime(event.at)}</time>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ListingCard({
  listing,
  owner,
}: {
  listing: InquiryListingSummary | null;
  owner: boolean;
}) {
  if (!listing) {
    return (
      <Card className="flex flex-col items-start gap-2 p-5">
        <CircleOff aria-hidden="true" className="size-6 text-ink-subtle" />
        <h2 className="text-subheading font-semibold text-ink">Listing no longer available</h2>
        <p className="text-body-sm text-ink-muted">
          It has been paused or taken down, so its details aren&apos;t shown. Your inquiry is kept
          here.
        </p>
      </Card>
    );
  }
  const place = [listing.locality, listing.city].filter(Boolean).join(", ");
  return (
    <Card className="overflow-hidden">
      <ListingImage
        src={listing.coverPhoto?.url ?? null}
        alt={listing.coverPhoto?.alt ?? ""}
        className="aspect-[16/10] w-full"
        sizes="(min-width: 768px) 22rem, 100vw"
      />
      <div className="flex flex-col gap-1 p-4">
        <p className="text-caption font-semibold text-ink-muted">
          {owner ? "Your listing" : "The listing"}
          {listing.statusLabel && ` · ${listing.statusLabel}`}
        </p>
        <h2 className="text-subheading font-semibold text-ink">{listing.title}</h2>
        <p className="text-caption text-ink-muted">
          {[listing.typeLabel, place].filter(Boolean).join(" · ")}
        </p>
        {listing.rent && (
          <p className="text-body-sm font-semibold text-ink">
            {formatMoney({
              amountMinor: listing.rent.amountMinor,
              currency: listing.rent.currency,
            })}{" "}
            <span className="font-normal text-ink-muted">{listing.rent.basisLabel}</span>
          </p>
        )}
        {!owner && listing.providerName && (
          <p className="text-caption text-ink-muted">Listed by {listing.providerName}</p>
        )}
        {owner && !listing.active && (
          <p className="text-caption text-ink-muted">
            It isn&apos;t active, so it takes no new inquiries and this one can&apos;t be accepted.
          </p>
        )}
        <div className="mt-2">
          <ButtonLink
            href={owner ? `/listings/${listing.id}` : `/discover/rooms/${listing.id}`}
            variant="secondary"
            size="sm"
          >
            {owner ? "Manage listing" : "View listing"}
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}

function RequesterSection({ inquiry }: { inquiry: Extract<InquiryView, { role: "owner" }> }) {
  const { requester } = inquiry;
  if (!requester.available) {
    return (
      <Card className="flex items-start gap-3 p-5">
        <UserX aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-muted" />
        <div>
          <h2 className="text-subheading font-semibold text-ink">Member unavailable</h2>
          <p className="mt-1 text-body-sm text-ink-muted">
            This member has hidden their profile or their account isn&apos;t active, so their
            details aren&apos;t shown.
          </p>
        </div>
      </Card>
    );
  }
  return (
    <section aria-labelledby="requester-heading" className="flex flex-col gap-3">
      <h2 id="requester-heading" className="text-subheading font-semibold text-ink">
        Who&apos;s asking
      </h2>
      <RoommateProfileCard
        profile={toCardData(requester.profile)}
        variant="feature"
        hideCompatibility
        headingLevel="h3"
      />
      <PublicProfileDetails profile={requester.profile} headingLevel="h3" />
    </section>
  );
}

/** Shown for an inquiry the viewer isn't part of, or one that doesn't exist. */
export function InquiryUnavailable() {
  return (
    <PageContainer>
      <h1 className="sr-only">Inquiry</h1>
      <EmptyState
        className="mt-6"
        icon={<CircleOff />}
        size="page"
        headingLevel="h2"
        title="This inquiry isn't available"
        description="The link may be wrong, or it isn't one of yours."
        action={<ButtonLink href="/inquiries/sent">Go to your inquiries</ButtonLink>}
      />
    </PageContainer>
  );
}
