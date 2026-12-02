"use client";

import {
  Ban,
  Flag,
  HeartHandshake,
  MessageCircle,
  MessageSquareText,
  MoreHorizontal,
  UserX,
} from "lucide-react";
import { DemoNotice } from "@/components/feedback/preview-notices";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader, ResponsiveGrid } from "@/components/layout/page";
import { CompatibilityRing } from "@/components/product/compatibility";
import { LocationDisplay } from "@/components/product/details";
import { PortraitPlaceholder, RoomIllustration } from "@/components/product/placeholders";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { demoInquiries, demoMatches, findDemoListing, findDemoRoommate } from "@/data/demo";
import { useDemoSession } from "@/features/demo-session/demo-session";
import { useProfilePreview } from "@/features/roommates/profile-preview";
import { useListingPreviews } from "@/features/rooms/listing-previews";
import { formatDate, formatMoney, rentBasisLabel } from "@/lib/format";
import type { InquiryStatus } from "@/types/domain";

const inquiryStatus: Record<
  InquiryStatus,
  { label: string; tone: "info" | "success" | "neutral" }
> = {
  sent: { label: "Awaiting reply", tone: "info" },
  responded: { label: "Provider replied", tone: "success" },
  listing_unavailable: { label: "No longer available", tone: "neutral" },
};

export function MatchesView() {
  const { persona } = useDemoSession();
  const toast = useToast();
  const listingPreviews = useListingPreviews();
  const preview = useProfilePreview({
    footer: (profile) => {
      const match = demoMatches.find((m) => m.profileId === profile.id);
      return match ? (
        <ButtonLink
          href={`/messages/${match.conversationId}`}
          leadingIcon={<MessageCircle aria-hidden="true" className="size-4" />}
        >
          Open conversation
        </ButtonLink>
      ) : null;
    },
  });
  const isNew = persona === "new";
  const matches = isNew ? [] : demoMatches;
  const inquiries = isNew ? [] : demoInquiries;

  const laterPhase = (feature: string) => () =>
    toast({
      title: `${feature} isn't available yet`,
      description: "Safety tools arrive with accounts and messaging.",
    });

  const matchesPanel =
    matches.length === 0 ? (
      <EmptyState
        icon={<HeartHandshake />}
        title="No matches yet"
        description="A match happens when you and another person are both interested. Then you can chat."
        action={<ButtonLink href="/discover/roommates">Discover roommates</ButtonLink>}
      />
    ) : (
      <ResponsiveGrid as="ul">
        {matches.map((match) => {
          const person = findDemoRoommate(match.profileId);
          if (!person) return null;
          return (
            <li
              key={match.id}
              className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs"
            >
              <div className="flex items-start gap-3">
                <PortraitPlaceholder
                  tone={person.portraitTone}
                  className="size-16 shrink-0 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-subheading font-semibold text-ink">
                    {person.displayName}
                  </h3>
                  <p className="truncate text-caption text-ink-muted">{person.occupation.title}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {match.status === "new" ? (
                      <Badge tone="coral">New match</Badge>
                    ) : (
                      <Badge tone="primary">Chatting</Badge>
                    )}
                  </div>
                </div>
                <DropdownMenu
                  label={`More options for ${person.displayName}`}
                  items={[
                    {
                      label: "Unmatch",
                      icon: <UserX />,
                      hint: "Later phase",
                      disabled: true,
                      onSelect: laterPhase("Unmatching"),
                    },
                    {
                      label: "Report",
                      icon: <Flag />,
                      hint: "Later phase",
                      disabled: true,
                      onSelect: laterPhase("Reporting"),
                    },
                    {
                      label: "Block",
                      icon: <Ban />,
                      hint: "Later phase",
                      disabled: true,
                      tone: "danger",
                      onSelect: laterPhase("Blocking"),
                    },
                  ]}
                  trigger={({ ref, ...props }) => (
                    <button
                      ref={ref}
                      type="button"
                      aria-label={`More options for ${person.displayName}`}
                      className="-mt-1 -mr-1 inline-flex size-9 items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted"
                      {...props}
                    >
                      <MoreHorizontal aria-hidden="true" className="size-5" />
                    </button>
                  )}
                />
              </div>
              <p className="mt-3 text-body-sm text-ink">
                <span className="font-semibold">You both want to connect.</span>{" "}
                <span className="text-ink-muted">Matched {formatDate(match.matchedOn)}.</span>
              </p>
              <CompatibilityRing estimate={person.compatibility} size="sm" className="mt-3" />
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => preview.open(person)}>
                  Profile<span className="sr-only">: {person.displayName}</span>
                </Button>
                <ButtonLink href={`/messages/${match.conversationId}`} variant="primary">
                  {match.status === "new" ? "Say hello" : "Message"}
                  <span className="sr-only"> {person.displayName}</span>
                </ButtonLink>
              </div>
            </li>
          );
        })}
      </ResponsiveGrid>
    );

  const inquiriesPanel = (
    <div className="space-y-4">
      <p className="text-body-sm text-ink-muted">
        Inquiries you&apos;ve sent about rooms. They go to the listing provider and are separate
        from roommate matches.
      </p>
      {inquiries.length === 0 ? (
        <EmptyState
          icon={<MessageSquareText />}
          title="No room inquiries yet"
          description="Use “Ask about this room” on a listing to contact its provider."
          action={<ButtonLink href="/discover/rooms">Discover rooms</ButtonLink>}
        />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {inquiries.map((inquiry) => {
            const listing = findDemoListing(inquiry.listingId);
            if (!listing) return null;
            const status = inquiryStatus[inquiry.status];
            return (
              <li key={inquiry.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <RoomIllustration
                  variant={listing.illustration}
                  className="h-20 w-full shrink-0 rounded-lg sm:w-28"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="text-body-sm font-semibold text-ink">{listing.title}</h3>
                  <LocationDisplay localities={[listing.locality]} className="mt-0.5" />
                  <p className="mt-0.5 text-caption text-ink-muted">
                    {formatMoney(listing.rent)} {rentBasisLabel[listing.rentBasis]} · Sent{" "}
                    {formatDate(inquiry.sentOn)}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                  <Badge tone={status.tone} size="md">
                    {status.label}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={listingPreviews.cardProps(listing).onViewDetails}
                  >
                    View listing<span className="sr-only">: {listing.title}</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <PageContainer>
      <PageHeader
        title="Matches"
        description="People you both want to connect with. Only matched people can message each other."
      />
      <DemoNotice className="mt-4" />
      <Tabs
        className="mt-6"
        label="Connections"
        tabs={[
          {
            id: "matches",
            label: "Roommate matches",
            count: matches.length,
            content: matchesPanel,
          },
          {
            id: "inquiries",
            label: "Room inquiries",
            count: inquiries.length,
            content: inquiriesPanel,
          },
        ]}
      />
      {preview.modal}
      {listingPreviews.modals}
    </PageContainer>
  );
}
