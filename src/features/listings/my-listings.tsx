"use client";

import {
  Archive,
  CirclePause,
  CirclePlay,
  ClipboardList,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Send,
  TriangleAlert,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { DemoNotice, LaterPhaseButton } from "@/components/feedback/preview-notices";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ListingStatusBadge, LocationDisplay } from "@/components/product/details";
import { RoomIllustration } from "@/components/product/placeholders";
import { Button } from "@/components/ui/button";
import { DropdownMenu, type DropdownItem } from "@/components/ui/dropdown-menu";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { demoOwnListings } from "@/data/demo";
import { useDemoSession } from "@/features/demo-session/demo-session";
import { formatDate, formatMoney, pluralize, rentBasisLabel } from "@/lib/format";
import { listingStatusMeta, roomTypeLabel } from "@/lib/labels";
import type { ListingStatus, OwnListing } from "@/types/domain";

const statusOrder: ListingStatus[] = [
  "active",
  "draft",
  "pending_review",
  "paused",
  "rejected",
  "archived",
];

/** Conceptual transitions from KB §12, shown as actions (not yet functional). */
function transitionsFor(status: ListingStatus): Array<{ label: string; icon: ReactNode }> {
  switch (status) {
    case "draft":
      return [{ label: "Submit for review", icon: <Send /> }];
    case "pending_review":
      return [];
    case "active":
      return [
        { label: "Pause listing", icon: <CirclePause /> },
        { label: "Archive listing", icon: <Archive /> },
      ];
    case "paused":
      return [
        { label: "Resume listing", icon: <CirclePlay /> },
        { label: "Archive listing", icon: <Archive /> },
      ];
    case "rejected":
      return [{ label: "Appeal decision", icon: <Scale /> }];
    case "archived":
      return [{ label: "Restore as draft", icon: <RotateCcw /> }];
  }
}

export function MyListings() {
  const { persona } = useDemoSession();
  const toast = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const listings = persona === "new" ? [] : demoOwnListings;

  const laterPhase = (action: string) => () =>
    toast({
      title: `${action} isn't available yet`,
      description: "Listing management arrives with the listings phase. Nothing was changed.",
    });

  const list = (items: OwnListing[]) =>
    items.length === 0 ? (
      <EmptyState
        icon={<ClipboardList />}
        title="Nothing here"
        description="No listings currently have this status."
      />
    ) : (
      <ul className="space-y-3">
        {items.map((listing) => (
          <ListingRow key={listing.id} listing={listing} onLaterPhase={laterPhase} />
        ))}
      </ul>
    );

  return (
    <PageContainer>
      <PageHeader
        title="My listings"
        description="Rooms and flats you've listed. New listings start as drafts and are reviewed before they appear in discovery."
        actions={
          <Button
            leadingIcon={<Plus aria-hidden="true" className="size-4" />}
            onClick={() => setCreateOpen(true)}
          >
            Create listing
          </Button>
        }
      />
      <DemoNotice className="mt-4" />

      {listings.length === 0 ? (
        <EmptyState
          className="mt-8"
          icon={<ClipboardList />}
          title="You haven't listed a room yet"
          description="Have a spare room or a flat to share? List it to find a compatible person to live with."
          action={
            <Button
              leadingIcon={<Plus aria-hidden="true" className="size-4" />}
              onClick={() => setCreateOpen(true)}
            >
              Create listing
            </Button>
          }
        />
      ) : (
        <Tabs
          className="mt-6"
          label="Filter listings by status"
          tabs={[
            { id: "all", label: "All", count: listings.length, content: list(listings) },
            ...statusOrder.map((status) => {
              const items = listings.filter((listing) => listing.status === status);
              return {
                id: status,
                label: listingStatusMeta[status].label,
                count: items.length,
                content: list(items),
              };
            }),
          ]}
        />
      )}

      <details className="group mt-8 rounded-xl border border-line bg-surface p-4">
        <summary className="cursor-pointer text-body-sm font-semibold text-ink marker:text-ink-subtle">
          What do the listing statuses mean?
        </summary>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {statusOrder.map((status) => (
            <div key={status} className="flex flex-col items-start gap-1">
              <dt>
                <ListingStatusBadge status={status} />
              </dt>
              <dd className="text-caption text-ink-muted">
                {listingStatusMeta[status].description}
              </dd>
            </div>
          ))}
        </dl>
      </details>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a listing"
        description="Here's what creating a listing will involve. The form itself arrives in a later phase."
        footer={<Button onClick={() => setCreateOpen(false)}>Got it</Button>}
      >
        <ol className="space-y-3">
          {[
            [
              "The basics",
              "Room type, furnishing, how many spots are open, and your role (owner, authorised representative or current flatmate).",
            ],
            [
              "Rent and charges",
              "Monthly rent — per person or total — plus deposit, maintenance and any one-time charges as separate amounts.",
            ],
            [
              "Photos",
              "Clear photos of the room and shared spaces. Location data is removed from images.",
            ],
            [
              "Area and availability",
              "An approximate area for discovery and an available-from date. Your exact address is shared later, by you.",
            ],
            ["Review", "Listings are checked before they appear in discovery."],
          ].map(([title, body], index) => (
            <li key={title} className="flex gap-3">
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-50 text-label font-bold text-primary-800">
                {index + 1}
              </span>
              <span>
                <span className="block text-body-sm font-semibold text-ink">{title}</span>
                <span className="block text-caption text-ink-muted">{body}</span>
              </span>
            </li>
          ))}
        </ol>
      </Modal>
    </PageContainer>
  );
}

function ListingRow({
  listing,
  onLaterPhase,
}: {
  listing: OwnListing;
  onLaterPhase: (action: string) => () => void;
}) {
  const transitions = transitionsFor(listing.status);
  const menuItems: DropdownItem[] = transitions.map((t) => ({
    label: t.label,
    icon: t.icon,
    hint: "Later phase",
    disabled: true,
    onSelect: onLaterPhase(t.label),
  }));

  return (
    <li className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 shadow-xs sm:flex-row">
      <RoomIllustration
        variant={listing.illustration}
        className="h-32 w-full shrink-0 rounded-lg sm:h-auto sm:w-40"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-subheading font-semibold text-ink">{listing.title}</h3>
          <ListingStatusBadge status={listing.status} />
        </div>
        <LocationDisplay localities={[listing.locality]} className="mt-1" />
        <p className="mt-1 text-body-sm text-ink-muted">
          <span className="font-semibold text-ink">{formatMoney(listing.rent)}</span>{" "}
          {rentBasisLabel[listing.rentBasis]} · {roomTypeLabel[listing.roomType]}
        </p>
        <p className="mt-2 text-caption text-ink-muted">
          Edited {formatDate(listing.lastEditedOn)}
          {listing.status === "active" && (
            <>
              {" "}
              · Availability confirmed {formatDate(listing.availabilityConfirmedOn)} ·{" "}
              {pluralize(listing.inquiryCount, "inquiry", "inquiries")} (sample)
            </>
          )}
        </p>
        {listing.moderationNote && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-danger-50 px-3 py-2 text-caption text-danger-700">
            <TriangleAlert aria-hidden="true" className="mt-px size-4 shrink-0" />
            <span>
              <strong className="font-semibold">Reviewer note:</strong> {listing.moderationNote}
            </span>
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <LaterPhaseButton
            feature="Editing listings"
            variant="secondary"
            size="sm"
            leadingIcon={<Pencil aria-hidden="true" className="size-4" />}
          >
            Edit<span className="sr-only"> {listing.title}</span>
          </LaterPhaseButton>
          {menuItems.length > 0 && (
            <DropdownMenu
              align="start"
              label={`Actions for ${listing.title}`}
              items={menuItems}
              trigger={({ ref, ...props }) => (
                <button
                  ref={ref}
                  type="button"
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-label font-semibold text-ink hover:bg-surface-muted"
                  {...props}
                >
                  <MoreHorizontal aria-hidden="true" className="size-4" />
                  More<span className="sr-only"> actions for {listing.title}</span>
                </button>
              )}
            />
          )}
        </div>
      </div>
    </li>
  );
}
