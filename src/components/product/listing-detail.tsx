import { Info } from "lucide-react";
import { formatDate, formatMoney } from "@/lib/format";
import { amenityLabel, furnishingLabel, providerRoleLabel, roomTypeLabel } from "@/lib/labels";
import type { Listing } from "@/types/domain";
import { LocationDisplay, RentDisplay, TagList, VerificationExplainer } from "./details";
import { RoomIllustration } from "./placeholders";

/** Full listing preview, shown in a modal. Address stays approximate (KB §8). */
export function ListingDetail({ listing }: { listing: Listing }) {
  const facts: Array<[string, string]> = [
    ["Room type", roomTypeLabel[listing.roomType]],
    ["Furnishing", furnishingLabel[listing.furnishing]],
    ["Occupancy", `${listing.occupancy.available} of ${listing.occupancy.total} spots open`],
    ["Available from", formatDate(listing.availableFrom, true)],
    ["Deposit", listing.deposit ? formatMoney(listing.deposit) : "Not stated"],
    [
      "Maintenance",
      listing.maintenance ? `${formatMoney(listing.maintenance)} / month` : "Not stated",
    ],
  ];

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-lg">
        <RoomIllustration variant={listing.illustration} className="aspect-[16/8]" />
        <p className="bg-surface-muted px-3 py-1.5 text-micro text-ink-muted">
          Illustration — listing photos arrive with media upload in a later phase.
        </p>
      </div>

      <div>
        <RentDisplay rent={listing.rent} basis={listing.rentBasis} size="lg" />
        <LocationDisplay localities={[listing.locality]} showApproxNote className="mt-1" />
      </div>

      <p className="text-body text-ink">{listing.description}</p>

      <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-b border-line py-2">
            <dt className="text-body-sm text-ink-muted">{label}</dt>
            <dd className="text-right text-body-sm font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby={`${listing.id}-amenities`}>
        <h3 id={`${listing.id}-amenities`} className="mb-2 text-subheading font-semibold text-ink">
          Amenities
        </h3>
        <TagList
          label="Amenities"
          kind="interest"
          items={listing.amenities.map((a) => amenityLabel[a])}
        />
      </section>

      {listing.houseRules.length > 0 && (
        <section aria-labelledby={`${listing.id}-rules`}>
          <h3 id={`${listing.id}-rules`} className="mb-2 text-subheading font-semibold text-ink">
            House rules
          </h3>
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-ink">
            {listing.houseRules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby={`${listing.id}-provider`}>
        <h3 id={`${listing.id}-provider`} className="mb-2 text-subheading font-semibold text-ink">
          Listed by
        </h3>
        <p className="text-body-sm text-ink">
          {listing.provider.displayName} · {providerRoleLabel[listing.provider.role]}
        </p>
        <p className="mt-1 text-caption text-ink-muted">
          The role is stated by the provider. Platform verification is a separate status.
        </p>
        <div className="mt-3">
          <VerificationExplainer checks={listing.verification} />
        </div>
      </section>

      <p className="flex items-start gap-2 rounded-lg bg-surface-muted p-3 text-caption text-ink-muted">
        <Info aria-hidden="true" className="mt-px size-4 shrink-0 text-primary-700" />
        <span>
          Preferred area only — the exact address is shared by the listing provider later.
          Availability last confirmed {formatDate(listing.availabilityConfirmedOn, true)}. Never pay
          a deposit before you have seen the room and checked the agreement.
        </span>
      </p>
    </div>
  );
}
