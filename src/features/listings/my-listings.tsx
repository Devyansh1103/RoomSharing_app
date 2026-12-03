"use client";

import { ClipboardList, Eye, MoreHorizontal, Pencil, Plus, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ListingStatusBadge } from "@/components/product/details";
import { Button, ButtonLink } from "@/components/ui/button";
import { DropdownMenu, type DropdownItem } from "@/components/ui/dropdown-menu";
import { Tabs } from "@/components/ui/tabs";
import { getJson } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { Spinner } from "@/features/auth/spinner";
import { formatDayAndTime, pluralize } from "@/lib/format";
import { LISTING_LIMITS, STATUS_META, type ListingStatus } from "@/lib/listings/catalog";
import type { ListingSummary } from "@/lib/listings/types";
import { formatAmount, rentBasisTag, typeLabel } from "@/lib/listings/values";
import { ListingImage } from "@/components/product/listing-image";
import {
  commandIcon,
  commandLabel,
  useListingCommands,
  type ListingCommand,
} from "./listing-actions";

export interface ListingPage {
  listings: ListingSummary[];
  counts: Partial<Record<ListingStatus, number>>;
  nextCursor: string | null;
}

type Filter = "ALL" | ListingStatus;

/** Order of the status filters: what needs attention first. */
const FILTER_ORDER: ListingStatus[] = [
  "ACTIVE",
  "DRAFT",
  "PENDING_REVIEW",
  "PAUSED",
  "REJECTED",
  "ARCHIVED",
];

/**
 * "My listings": the owner's real listings from the server, filtered by status, with the
 * lifecycle actions each status allows (the server re-checks every one).
 */
export function MyListings({ initial }: { initial: ListingPage }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [page, setPage] = useState(initial);
  const [loading, setLoading] = useState<"filter" | "more" | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const total = Object.values(page.counts).reduce((sum, n) => sum + (n ?? 0), 0);
  const open = total - (page.counts.ARCHIVED ?? 0);
  const atLimit = open >= LISTING_LIMITS.openListingsMax;

  async function load(next: Filter, cursor?: string) {
    setLoading(cursor ? "more" : "filter");
    setLoadError(null);
    const params = new URLSearchParams();
    if (next !== "ALL") params.set("status", next);
    if (cursor) params.set("cursor", cursor);
    const query = params.toString();
    const result = await getJson<ListingPage>(`/api/listings/me${query ? `?${query}` : ""}`);
    setLoading(null);
    if (!result.ok) {
      setLoadError(result.message);
      return;
    }
    setPage((previous) =>
      cursor
        ? { ...result.data, listings: [...previous.listings, ...result.data.listings] }
        : result.data,
    );
  }

  const commands = useListingCommands({
    onChanged: () => {
      void load(filter);
      router.refresh();
    },
  });

  function changeFilter(id: string) {
    const next = id as Filter;
    setFilter(next);
    void load(next);
  }

  const createButton = atLimit ? (
    <Button disabled leadingIcon={<Plus aria-hidden="true" className="size-4" />}>
      Create listing
    </Button>
  ) : (
    <ButtonLink href="/listings/new" leadingIcon={<Plus aria-hidden="true" className="size-4" />}>
      Create listing
    </ButtonLink>
  );

  const list = (
    <div aria-busy={loading === "filter"}>
      {loadError && (
        <FormAlert tone="error" className="mb-4">
          {loadError}
          <div className="mt-2">
            <Button size="sm" variant="secondary" onClick={() => void load(filter)}>
              Try again
            </Button>
          </div>
        </FormAlert>
      )}
      {loading === "filter" ? (
        <p role="status" className="flex items-center gap-2 py-6 text-body-sm text-ink-muted">
          <Spinner /> Loading listings…
        </p>
      ) : page.listings.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title="Nothing here"
          description={
            filter === "ALL"
              ? "You have no listings."
              : `You have no listings that are ${STATUS_META[filter].label.toLowerCase()}.`
          }
        />
      ) : (
        <ul className="space-y-3">
          {page.listings.map((listing) => (
            <ListingRow
              key={listing.id}
              listing={listing}
              busy={commands.busy === listing.id}
              error={commands.error?.id === listing.id ? commands.error : null}
              onCommand={(command) =>
                commands.request({ id: listing.id, title: listing.title }, command)
              }
            />
          ))}
        </ul>
      )}
      {page.nextCursor && loading !== "filter" && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            disabled={loading === "more"}
            leadingIcon={loading === "more" ? <Spinner /> : undefined}
            onClick={() => void load(filter, page.nextCursor ?? undefined)}
          >
            {loading === "more" ? "Loading…" : "Show more"}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <PageContainer>
      <PageHeader
        title="My listings"
        description="Rooms and flats you've listed. New listings start as drafts and are reviewed before other members can see them."
        actions={createButton}
      />
      {atLimit && (
        <FormAlert tone="info" className="mt-4">
          You have {LISTING_LIMITS.openListingsMax} listings that aren&apos;t archived, which is the
          limit. Archive one to create another.
        </FormAlert>
      )}

      {total === 0 ? (
        <EmptyState
          className="mt-8"
          icon={<ClipboardList />}
          title="You haven't listed a place yet"
          description="Have a spare room or a flat to share? Create a listing — it stays a private draft until you submit it for review."
          action={createButton}
        />
      ) : (
        <Tabs
          className="mt-6"
          label="Filter listings by status"
          value={filter}
          onValueChange={changeFilter}
          tabs={[
            { id: "ALL", label: "All", count: total, content: list },
            ...FILTER_ORDER.map((status) => ({
              id: status,
              label: STATUS_META[status].label,
              count: page.counts[status] ?? 0,
              content: list,
            })),
          ]}
        />
      )}

      <details className="group mt-8 rounded-xl border border-line bg-surface p-4">
        <summary className="cursor-pointer text-body-sm font-semibold text-ink marker:text-ink-subtle">
          What do the listing statuses mean?
        </summary>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {FILTER_ORDER.map((status) => (
            <div key={status} className="flex flex-col items-start gap-1">
              <dt>
                <ListingStatusBadge status={status} />
              </dt>
              <dd className="text-caption text-ink-muted">{STATUS_META[status].description}</dd>
            </div>
          ))}
        </dl>
      </details>

      {commands.dialog}
    </PageContainer>
  );
}

function ListingRow({
  listing,
  busy,
  error,
  onCommand,
}: {
  listing: ListingSummary;
  busy: boolean;
  error: { message: string; problems?: string[] } | null;
  onCommand: (command: ListingCommand) => void;
}) {
  const title = listing.title ?? "Untitled draft";
  const place = [listing.locality, listing.city].filter(Boolean).join(", ");
  const commands: ListingCommand[] = [
    ...listing.actions,
    ...(listing.deletable ? (["delete"] as const) : []),
  ];
  const items: DropdownItem[] = commands.map((command) => ({
    label: commandLabel(command),
    icon: commandIcon[command],
    tone: command === "delete" ? "danger" : "default",
    disabled: busy,
    onSelect: () => onCommand(command),
  }));

  return (
    <li
      data-listing-id={listing.id}
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 shadow-xs sm:flex-row"
    >
      <ListingImage
        src={listing.coverPhotoUrl}
        alt=""
        sizes="(min-width: 640px) 10rem, 100vw"
        className="aspect-[4/3] w-full shrink-0 rounded-lg sm:w-40"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 text-subheading font-semibold break-words text-ink">{title}</h2>
          <ListingStatusBadge status={listing.status} />
        </div>
        <p className="mt-1 text-body-sm text-ink-muted">
          {typeLabel(listing.listingType)}
          {place && <> · {place}</>}
        </p>
        {listing.rentMinor !== null && (
          <p className="mt-1 text-body-sm text-ink-muted">
            <span className="font-semibold text-ink">
              {formatAmount(listing.rentMinor, listing.currency)}
            </span>{" "}
            {rentBasisTag(listing.rentBasis)}
          </p>
        )}
        <p className="mt-2 text-caption text-ink-muted">
          Updated {formatDayAndTime(listing.updatedAt)} · {pluralize(listing.photoCount, "photo")}
          {listing.availabilityConfirmedAt &&
            (listing.status === "ACTIVE" || listing.status === "PAUSED") && (
              <> · Availability confirmed {formatDayAndTime(listing.availabilityConfirmedAt)}</>
            )}
        </p>
        {listing.status === "REJECTED" && listing.rejectionReason && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-danger-50 px-3 py-2 text-caption text-danger-700">
            <TriangleAlert aria-hidden="true" className="mt-px size-4 shrink-0" />
            <span>
              <strong className="font-semibold">Why it wasn&apos;t approved:</strong>{" "}
              {listing.rejectionReason}
            </span>
          </p>
        )}
        {error && (
          <FormAlert tone="error" className="mt-3">
            {error.message}
            {error.problems && error.problems.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {error.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            )}
          </FormAlert>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <ButtonLink
            href={`/listings/${listing.id}`}
            variant="secondary"
            size="sm"
            leadingIcon={<Eye aria-hidden="true" className="size-4" />}
          >
            Manage<span className="sr-only"> {title}</span>
          </ButtonLink>
          {listing.editable && (
            <ButtonLink
              href={`/listings/${listing.id}/edit`}
              variant="secondary"
              size="sm"
              leadingIcon={<Pencil aria-hidden="true" className="size-4" />}
            >
              Edit<span className="sr-only"> {title}</span>
            </ButtonLink>
          )}
          {items.length > 0 && (
            <DropdownMenu
              align="start"
              label={`Actions for ${title}`}
              items={items}
              trigger={({ ref, ...props }) => (
                <button
                  ref={ref}
                  type="button"
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-label font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
                  {...props}
                >
                  {busy ? <Spinner /> : <MoreHorizontal aria-hidden="true" className="size-4" />}
                  More<span className="sr-only"> actions for {title}</span>
                </button>
              )}
            />
          )}
        </div>
      </div>
    </li>
  );
}
