import {
  BedDouble,
  Bookmark,
  CalendarDays,
  DoorOpen,
  MessageSquareText,
  Sofa,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/cn";
import { formatDate, formatMoney, rentBasisLabel } from "@/lib/format";
import { amenityLabel, furnishingLabel, providerRoleLabel, roomTypeLabel } from "@/lib/labels";
import type { PublicListing } from "@/lib/listings/types";
import type {
  Listing,
  Locality,
  Money,
  RoomIllustrationVariant,
  VerificationCheck,
} from "@/types/domain";
import { Fact, LocationDisplay, RentDisplay, TagList, VerificationBadges } from "./details";
import { ListingImage } from "./listing-image";
import { RoomIllustration } from "./placeholders";

/**
 * What the listing card shows. Real listings (Phase 6/7) come from the public view
 * (`listingCardFromPublic`); the Phase 1 sample listings still used on the landing and home
 * previews come through `listingCardFromDemo`. Nothing here is private: area-level location,
 * listed facts and the provider's public name only.
 */
export interface ListingCardData {
  id: string;
  title: string;
  rent: Money | { amountMinor: number; currency: string };
  rentBasisLabel: string;
  /** null = not stated; 0 = no deposit. */
  deposit: Money | { amountMinor: number; currency: string } | null;
  locality: Locality;
  typeLabel: string;
  furnishingLabel: string | null;
  /** "Now", "From 5 Jan 2027", … */
  availableLabel: string | null;
  occupancyLabel?: string | null;
  amenities: string[];
  provider: { displayName: string | null; roleLabel: string };
  verification?: VerificationCheck[];
  /** A real cover photo; when absent the illustration (sample data) or "no photo" panel shows. */
  cover?: { url: string; alt: string } | null;
  illustration?: RoomIllustrationVariant;
}

export function listingCardFromDemo(listing: Listing): ListingCardData {
  return {
    id: listing.id,
    title: listing.title,
    rent: listing.rent,
    rentBasisLabel: rentBasisLabel[listing.rentBasis],
    deposit: listing.deposit ?? null,
    locality: listing.locality,
    typeLabel: roomTypeLabel[listing.roomType],
    furnishingLabel: furnishingLabel[listing.furnishing],
    availableLabel: `From ${formatDate(listing.availableFrom)}`,
    occupancyLabel: `${listing.occupancy.available} of ${listing.occupancy.total} open`,
    amenities: listing.amenities.map((amenity) => amenityLabel[amenity]),
    provider: {
      displayName: listing.provider.displayName,
      roleLabel: providerRoleLabel[listing.provider.role],
    },
    verification: listing.verification,
    illustration: listing.illustration,
  };
}

export function listingCardFromPublic(listing: PublicListing): ListingCardData {
  const cover = listing.photos[0];
  return {
    id: listing.id,
    title: listing.title,
    rent: { amountMinor: listing.rent.amountMinor, currency: listing.rent.currency },
    rentBasisLabel: listing.rent.basisLabel,
    deposit:
      listing.card.depositMinor === null
        ? null
        : { amountMinor: listing.card.depositMinor, currency: listing.rent.currency },
    locality: { name: listing.location.locality, city: listing.location.city },
    typeLabel: listing.typeLabel,
    furnishingLabel: listing.card.furnishingLabel,
    availableLabel: listing.card.availableLabel,
    occupancyLabel:
      listing.card.bedrooms !== null
        ? `${listing.card.bedrooms} ${listing.card.bedrooms === 1 ? "bedroom" : "bedrooms"}`
        : null,
    amenities: listing.amenities,
    // Phase 12: a completed listing review ("Listing reviewed" and when).
    ...(listing.verification.length > 0 && { verification: listing.verification }),
    provider: {
      displayName: listing.provider.displayName,
      roleLabel: listing.provider.roleLabel,
    },
    cover: cover ? { url: cover.url, alt: cover.alt } : null,
  };
}

export interface PropertyListingCardProps {
  listing: ListingCardData;
  saved?: boolean;
  /** A save/unsave request is in flight: the button is disabled to prevent repeats. */
  saveBusy?: boolean;
  inquiryPreviewed?: boolean;
  onToggleSave?: () => void;
  /** Link to the details page (discovery); or a callback that opens a preview (samples). */
  detailsHref?: string;
  onViewDetails?: () => void;
  onAskAboutRoom?: () => void;
  headingLevel?: "h2" | "h3";
  /** Extra content under the facts, e.g. a "no longer available" note. */
  footer?: ReactNode;
  className?: string;
}

/**
 * Room/property listing card. Deliberately different from the person card: image-led,
 * teal accents, a "Room listing" label, price first, and Save (bookmark) / details actions.
 * Saving a listing is a bookmark — not a roommate like or a match (PRD §8.5, KB §11).
 */
export function PropertyListingCard({
  listing,
  saved,
  saveBusy,
  inquiryPreviewed,
  onToggleSave,
  detailsHref,
  onViewDetails,
  onAskAboutRoom,
  headingLevel: Heading = "h3",
  footer,
  className,
}: PropertyListingCardProps) {
  const headingId = `listing-${listing.id}-title`;
  const deposit = listing.deposit;

  return (
    <article
      aria-labelledby={headingId}
      data-listing-id={listing.id}
      className={cn(
        "@container flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm",
        className,
      )}
    >
      <div className="relative">
        {listing.illustration && !listing.cover ? (
          <RoomIllustration variant={listing.illustration} className="aspect-[16/10]" />
        ) : (
          <ListingImage
            src={listing.cover?.url ?? null}
            alt={listing.cover?.alt ?? ""}
            className="aspect-[16/10]"
            sizes="(min-width: 1024px) 22rem, (min-width: 640px) 50vw, 100vw"
          />
        )}
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <Badge tone="primary" icon={<BedDouble />}>
            Room listing
          </Badge>
          {onToggleSave && (
            <IconButton
              label={saved ? `Remove ${listing.title} from saved` : `Save ${listing.title}`}
              aria-pressed={saved}
              disabled={saveBusy}
              icon={<Bookmark className={cn(saved && "fill-current text-primary-700")} />}
              variant="overlay"
              size="sm"
              onClick={onToggleSave}
            />
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <RentDisplay rent={listing.rent} basisLabel={listing.rentBasisLabel} />
          {deposit && (
            <p className="text-caption text-ink-muted">
              {deposit.amountMinor === 0 ? "No deposit" : `Deposit ${formatMoney(deposit)}`}
            </p>
          )}
        </div>
        <div>
          <Heading id={headingId} className="text-subheading font-semibold break-words text-ink">
            {listing.title}
          </Heading>
          <LocationDisplay localities={[listing.locality]} showApproxNote className="mt-1" />
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
          <div>
            <dt className="sr-only">Room type</dt>
            <dd>
              <Fact icon={<DoorOpen />}>{listing.typeLabel}</Fact>
            </dd>
          </div>
          {listing.furnishingLabel && (
            <div>
              <dt className="sr-only">Furnishing</dt>
              <dd>
                <Fact icon={<Sofa />}>{listing.furnishingLabel}</Fact>
              </dd>
            </div>
          )}
          {listing.occupancyLabel && (
            <div>
              <dt className="sr-only">Size</dt>
              <dd>
                <Fact icon={<Users />}>{listing.occupancyLabel}</Fact>
              </dd>
            </div>
          )}
          {listing.availableLabel && (
            <div>
              <dt className="sr-only">Available</dt>
              <dd>
                <Fact icon={<CalendarDays />}>
                  {listing.availableLabel === "Now" ? "Available now" : listing.availableLabel}
                </Fact>
              </dd>
            </div>
          )}
        </dl>

        {listing.amenities.length > 0 && (
          <TagList label="Amenities" kind="interest" items={listing.amenities} limit={3} />
        )}

        <div className="flex items-center gap-2 border-t border-line pt-3">
          <Avatar
            name={listing.provider.displayName ?? "Member"}
            tone={listing.id.length}
            size="xs"
          />
          <p className="min-w-0 truncate text-caption text-ink-muted">
            Listed by{" "}
            <span className="font-semibold text-ink">
              {listing.provider.displayName ?? "a member"}
            </span>{" "}
            · {listing.provider.roleLabel}
          </p>
        </div>
        {listing.verification && <VerificationBadges checks={listing.verification} />}
        {footer}

        {(detailsHref || onViewDetails || onAskAboutRoom) && (
          <div className="mt-auto flex flex-col gap-2 pt-1 @[24rem]:flex-row">
            {detailsHref ? (
              <ButtonLink
                href={detailsHref}
                variant="secondary"
                className="w-full @[24rem]:w-auto @[24rem]:flex-1"
                aria-label={`View details: ${listing.title}`}
              >
                View details
              </ButtonLink>
            ) : (
              onViewDetails && (
                <Button
                  variant="secondary"
                  className="w-full @[24rem]:w-auto @[24rem]:flex-1"
                  onClick={onViewDetails}
                  aria-label={`View details: ${listing.title}`}
                >
                  View details
                </Button>
              )
            )}
            {onAskAboutRoom && (
              <Button
                variant={inquiryPreviewed ? "soft" : "primary"}
                className="w-full @[24rem]:w-auto @[24rem]:flex-1"
                leadingIcon={<MessageSquareText aria-hidden="true" className="size-4" />}
                onClick={onAskAboutRoom}
              >
                {inquiryPreviewed ? "Inquiry drafted" : "Ask about this room"}
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
