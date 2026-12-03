"use client";

import { CircleOff, Inbox, Send, UserX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ListingImage } from "@/components/product/listing-image";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { getJson } from "@/features/auth/api-client";
import { LoadMore } from "@/features/discovery/load-more";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { availableActions, statusCopy } from "@/lib/inquiries/lifecycle";
import type {
  InquiryListingSummary,
  InquiryStatus,
  ReceivedInquiry,
  ReceivedInquiryPage,
  SentInquiry,
  SentInquiryPage,
} from "@/lib/inquiries/types";
import { InquiryActions } from "./inquiry-actions";
import { dayOf, InquiryStatusBadge } from "./inquiry-status";

/* ───────────────────────────── Shared ───────────────────────────── */

const PAGE_INTRO =
  "Questions about rooms, between members and listing providers. An inquiry is separate from roommate matches and saved rooms.";

/** Sent / Received switch. Links, so each list has its own URL. */
export function InquiriesNav({ current }: { current: "sent" | "received" }) {
  const tabs = [
    { id: "sent", href: "/inquiries/sent", label: "Sent", icon: Send },
    { id: "received", href: "/inquiries/received", label: "Received", icon: Inbox },
  ] as const;
  return (
    <nav aria-label="Inquiries" className="mt-6 flex gap-1 border-b border-line">
      {tabs.map((tab) => {
        const active = tab.id === current;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-body-sm font-semibold",
              active
                ? "border-primary-600 text-primary-800"
                : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            <tab.icon aria-hidden="true" className="size-4" />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Keyset "show more" for either list. */
function usePagedList<T extends { id: string }>(
  initial: { inquiries: T[]; nextCursor: string | null },
  url: string,
) {
  const [items, setItems] = useState(initial.inquiries);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMore = async () => {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    const result = await getJson<{ inquiries: T[]; nextCursor: string | null }>(
      `${url}?cursor=${encodeURIComponent(cursor)}`,
    );
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setItems((current) => {
      const seen = new Set(current.map((i) => i.id));
      return [...current, ...result.data.inquiries.filter((i) => !seen.has(i.id))];
    });
    setCursor(result.data.nextCursor);
  };

  const update = (id: string, change: (item: T) => T) =>
    setItems((current) => current.map((item) => (item.id === id ? change(item) : item)));

  return { items, cursor, loading, error, loadMore, update };
}

function ListingFacts({ listing }: { listing: InquiryListingSummary }) {
  const place = [listing.locality, listing.city].filter(Boolean).join(", ");
  return (
    <p className="mt-0.5 text-caption text-ink-muted">
      {[
        listing.typeLabel,
        place,
        listing.rent &&
          `${formatMoney({ amountMinor: listing.rent.amountMinor, currency: listing.rent.currency })} ${listing.rent.basisLabel}`,
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );
}

function MessagePreview({ label, message }: { label: string; message: string | null }) {
  if (!message) return null;
  return (
    <p className="mt-2 line-clamp-2 text-body-sm text-ink">
      <span className="font-semibold">{label}: </span>
      {message}
    </p>
  );
}

/* ───────────────────────────── Sent ───────────────────────────── */

/** Inquiries the signed-in person sent, newest first, with their status and withdraw. */
export function SentInquiriesView({ initial }: { initial: SentInquiryPage }) {
  const list = usePagedList<SentInquiry>(initial, "/api/inquiries/sent");
  const onChanged = (id: string) => (status: InquiryStatus) =>
    list.update(id, (item) => ({
      ...item,
      status,
      actions: availableActions("requester", status),
    }));

  return (
    <PageContainer>
      <PageHeader title="Inquiries" description={PAGE_INTRO} />
      <InquiriesNav current="sent" />
      <div className="mt-6">
        {list.items.length === 0 ? (
          <EmptyState
            icon={<Send />}
            size="page"
            headingLevel="h2"
            title="No inquiries sent yet"
            description="Open a room in Discover and use “Ask about this room” to send its provider an inquiry."
            action={<ButtonLink href="/discover/rooms">Discover rooms</ButtonLink>}
          />
        ) : (
          <>
            <h2 className="sr-only">Sent inquiries</h2>
            <ul className="flex flex-col gap-4">
              {list.items.map((inquiry) => (
                <SentCard key={inquiry.id} inquiry={inquiry} onChanged={onChanged(inquiry.id)} />
              ))}
            </ul>
            <LoadMore
              hasMore={list.cursor !== null}
              loading={list.loading}
              error={list.error}
              onLoadMore={() => void list.loadMore()}
              shown={list.items.length}
              noun="inquiry"
            />
          </>
        )}
      </div>
    </PageContainer>
  );
}

function SentCard({
  inquiry,
  onChanged,
}: {
  inquiry: SentInquiry;
  onChanged: (status: InquiryStatus) => void;
}) {
  const { listing } = inquiry;
  const title = listing?.title ?? "Listing no longer available";
  const copy = statusCopy("requester", inquiry.status);
  return (
    <li
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 shadow-xs sm:flex-row"
      data-testid="sent-inquiry"
    >
      {listing ? (
        <ListingImage
          src={listing.coverPhoto?.url ?? null}
          alt={listing.coverPhoto?.alt ?? ""}
          className="aspect-[16/10] w-full shrink-0 rounded-lg sm:h-28 sm:w-40"
          sizes="(min-width: 640px) 10rem, 100vw"
        />
      ) : (
        <div className="flex aspect-[16/10] w-full shrink-0 items-center justify-center rounded-lg bg-surface-sunken sm:h-28 sm:w-40">
          <CircleOff aria-hidden="true" className="size-6 text-ink-subtle" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 text-subheading font-semibold text-ink">
            <Link href={`/inquiries/${inquiry.id}`} className="hover:underline">
              {title}
            </Link>
          </h3>
          <InquiryStatusBadge role="requester" status={inquiry.status} />
        </div>
        {listing ? (
          <ListingFacts listing={listing} />
        ) : (
          <p className="mt-0.5 text-caption text-ink-muted">
            It has been paused or taken down, so its details aren&apos;t shown.
          </p>
        )}
        <p className="mt-1 text-caption text-ink-muted">Sent {dayOf(inquiry.createdAt)}</p>
        <p className="mt-2 text-body-sm text-ink-muted">{copy.explanation}</p>
        <MessagePreview label="Your message" message={inquiry.message} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ButtonLink href={`/inquiries/${inquiry.id}`} variant="secondary" size="sm">
            View inquiry<span className="sr-only">: {title}</span>
          </ButtonLink>
          {listing && (
            <ButtonLink href={`/discover/rooms/${listing.id}`} variant="ghost" size="sm">
              View listing<span className="sr-only">: {title}</span>
            </ButtonLink>
          )}
          <InquiryActions
            inquiryId={inquiry.id}
            actions={inquiry.actions}
            subject={title}
            onChanged={onChanged}
          />
        </div>
      </div>
    </li>
  );
}

/* ───────────────────────────── Received ───────────────────────────── */

/** Inquiries about the signed-in person's own listings, newest first. */
export function ReceivedInquiriesView({ initial }: { initial: ReceivedInquiryPage }) {
  const list = usePagedList<ReceivedInquiry>(initial, "/api/inquiries/received");
  const onChanged = (id: string) => (status: InquiryStatus) =>
    list.update(id, (item) => ({ ...item, status, actions: availableActions("owner", status) }));

  return (
    <PageContainer>
      <PageHeader title="Inquiries" description={PAGE_INTRO} />
      <InquiriesNav current="received" />
      <div className="mt-6">
        {list.items.length === 0 ? (
          <EmptyState
            icon={<Inbox />}
            size="page"
            headingLevel="h2"
            title="No inquiries received yet"
            description="When members ask about one of your active listings, their inquiries appear here."
            action={<ButtonLink href="/listings">Go to my listings</ButtonLink>}
          />
        ) : (
          <>
            <h2 className="sr-only">Received inquiries</h2>
            <ul className="flex flex-col gap-4">
              {list.items.map((inquiry) => (
                <ReceivedCard
                  key={inquiry.id}
                  inquiry={inquiry}
                  onChanged={onChanged(inquiry.id)}
                />
              ))}
            </ul>
            <LoadMore
              hasMore={list.cursor !== null}
              loading={list.loading}
              error={list.error}
              onLoadMore={() => void list.loadMore()}
              shown={list.items.length}
              noun="inquiry"
            />
          </>
        )}
      </div>
    </PageContainer>
  );
}

function ReceivedCard({
  inquiry,
  onChanged,
}: {
  inquiry: ReceivedInquiry;
  onChanged: (status: InquiryStatus) => void;
}) {
  const { requester, listing } = inquiry;
  const name = requester.available ? requester.profile.displayName : "Member unavailable";
  const copy = statusCopy("owner", inquiry.status);
  return (
    <li
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs"
      data-testid="received-inquiry"
    >
      <div className="flex items-start gap-3">
        {requester.available ? (
          <Avatar name={name} src={requester.profile.photo?.url} size="lg" />
        ) : (
          <span className="inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-ink-muted">
            <UserX aria-hidden="true" className="size-6" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="min-w-0 text-subheading font-semibold text-ink">
              <Link href={`/inquiries/${inquiry.id}`} className="hover:underline">
                {name}
              </Link>
            </h3>
            <InquiryStatusBadge role="owner" status={inquiry.status} />
          </div>
          {requester.available && requester.profile.occupationTitle && (
            <p className="truncate text-caption text-ink-muted">
              {requester.profile.occupationTitle}
            </p>
          )}
          <p className="mt-1 text-caption text-ink-muted">
            About <span className="font-semibold text-ink">{listing.title}</span>
            {listing.statusLabel && ` (${listing.statusLabel})`} · {dayOf(inquiry.createdAt)}
          </p>
        </div>
      </div>
      <p className="text-body-sm text-ink-muted">{copy.explanation}</p>
      <MessagePreview label="Their message" message={inquiry.message} />
      <div className="flex flex-wrap items-center gap-2">
        <ButtonLink href={`/inquiries/${inquiry.id}`} variant="secondary" size="sm">
          Open inquiry<span className="sr-only"> from {name}</span>
        </ButtonLink>
        <InquiryActions
          inquiryId={inquiry.id}
          actions={inquiry.actions}
          subject={`inquiry from ${name}`}
          showMarkViewed
          onChanged={onChanged}
        />
      </div>
    </li>
  );
}
