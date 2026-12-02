import { BedDouble, Bookmark, CalendarDays, MessageSquareText, Sofa, Users } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/cn";
import { formatDate, formatMoney } from "@/lib/format";
import { amenityLabel, furnishingLabel, providerRoleLabel, roomTypeLabel } from "@/lib/labels";
import type { Listing } from "@/types/domain";
import { Fact, LocationDisplay, RentDisplay, TagList, VerificationBadges } from "./details";
import { RoomIllustration } from "./placeholders";

export interface PropertyListingCardProps {
  listing: Listing;
  saved?: boolean;
  inquiryPreviewed?: boolean;
  onToggleSave?: () => void;
  onViewDetails?: () => void;
  onAskAboutRoom?: () => void;
  headingLevel?: "h2" | "h3";
  className?: string;
}

/**
 * Room/property listing card. Deliberately different from the person card: image-led,
 * teal accents, a "Room listing" label, price first, and Save (bookmark) / "Ask about this
 * room" actions. A listing inquiry is not a mutual match (PRD §8.5, KB §11).
 */
export function PropertyListingCard({
  listing,
  saved,
  inquiryPreviewed,
  onToggleSave,
  onViewDetails,
  onAskAboutRoom,
  headingLevel: Heading = "h3",
  className,
}: PropertyListingCardProps) {
  const headingId = `listing-${listing.id}-title`;

  return (
    <article
      aria-labelledby={headingId}
      className={cn(
        "@container flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm",
        className,
      )}
    >
      <div className="relative">
        <RoomIllustration variant={listing.illustration} className="aspect-[16/10]" />
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <Badge tone="primary" icon={<BedDouble />}>
            Room listing
          </Badge>
          {onToggleSave && (
            <IconButton
              label={saved ? `Remove ${listing.title} from saved` : `Save ${listing.title}`}
              aria-pressed={saved}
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
          <RentDisplay rent={listing.rent} basis={listing.rentBasis} />
          {listing.deposit && (
            <p className="text-caption text-ink-muted">Deposit {formatMoney(listing.deposit)}</p>
          )}
        </div>
        <div>
          <Heading id={headingId} className="text-subheading font-semibold text-ink">
            {listing.title}
          </Heading>
          <LocationDisplay localities={[listing.locality]} showApproxNote className="mt-1" />
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
          <div>
            <dt className="sr-only">Room type</dt>
            <dd>
              <Fact icon={<BedDouble />}>{roomTypeLabel[listing.roomType]}</Fact>
            </dd>
          </div>
          <div>
            <dt className="sr-only">Furnishing</dt>
            <dd>
              <Fact icon={<Sofa />}>{furnishingLabel[listing.furnishing]}</Fact>
            </dd>
          </div>
          <div>
            <dt className="sr-only">Occupancy</dt>
            <dd>
              <Fact icon={<Users />}>
                {listing.occupancy.available} of {listing.occupancy.total} open
              </Fact>
            </dd>
          </div>
          <div>
            <dt className="sr-only">Available from</dt>
            <dd>
              <Fact icon={<CalendarDays />}>From {formatDate(listing.availableFrom)}</Fact>
            </dd>
          </div>
        </dl>

        <TagList
          label="Amenities"
          kind="interest"
          items={listing.amenities.map((amenity) => amenityLabel[amenity])}
          limit={3}
        />

        <div className="flex items-center gap-2 border-t border-line pt-3">
          <Avatar name={listing.provider.displayName} tone={listing.id.length} size="xs" />
          <p className="min-w-0 truncate text-caption text-ink-muted">
            Listed by <span className="font-semibold text-ink">{listing.provider.displayName}</span>{" "}
            · {providerRoleLabel[listing.provider.role]}
          </p>
        </div>
        <VerificationBadges checks={listing.verification} />

        {(onViewDetails || onAskAboutRoom) && (
          <div className="mt-auto flex flex-col gap-2 pt-1 @[24rem]:flex-row">
            {onViewDetails && (
              <Button
                variant="secondary"
                className="w-full @[24rem]:w-auto @[24rem]:flex-1"
                onClick={onViewDetails}
                aria-label={`View details: ${listing.title}`}
              >
                View details
              </Button>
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
