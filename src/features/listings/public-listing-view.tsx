import { CalendarCheck, Info, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { InterestTag, VerificationExplainer } from "@/components/product/details";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { formatAmount } from "@/lib/listings/values";
import type { PublicFact, PublicListing } from "@/lib/listings/types";
import { ListingImage } from "@/components/product/listing-image";

/**
 * A listing exactly as other signed-in members would see it. Rendered only from a
 * PublicListing (built by buildPublicListing, the one rule for what's public — D60), so the
 * owner's preview can't show anything that isn't really shared.
 */
export function PublicListingView({
  listing,
  headingLevel = "h2",
}: {
  listing: PublicListing;
  headingLevel?: "h1" | "h2";
}) {
  const Heading = headingLevel;
  const Sub = headingLevel === "h1" ? "h2" : "h3";
  const [cover, ...rest] = listing.photos;

  return (
    <article className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1fr]">
        <ListingImage
          src={cover?.url ?? null}
          alt={cover?.alt ?? ""}
          className="aspect-[4/3] w-full rounded-lg"
          sizes="(min-width: 640px) 40rem, 100vw"
        />
        {rest.length > 0 && (
          <ul aria-label="More photos" className="grid grid-cols-3 gap-2 sm:grid-cols-2">
            {rest.map((photo) => (
              <li key={photo.id}>
                <ListingImage
                  src={photo.url}
                  alt={photo.alt}
                  className="aspect-square w-full rounded-md"
                  sizes="10rem"
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="primary">{listing.typeLabel}</Badge>
          {listing.rent.negotiable && <Badge tone="sage">Rent negotiable</Badge>}
        </div>
        <Heading className="text-title font-semibold break-words text-ink">{listing.title}</Heading>
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-heading font-bold text-ink">
            {formatAmount(listing.rent.amountMinor, listing.rent.currency)}
          </span>
          <span className="text-caption text-ink-muted">{listing.rent.basisLabel}</span>
        </p>
        <p className="flex items-start gap-1.5 text-body-sm text-ink-muted">
          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-subtle" />
          <span>
            {listing.location.locality}, {listing.location.city}
            {listing.location.regionLabel && `, ${listing.location.regionLabel}`}
            {listing.location.landmark && ` · ${listing.location.landmark}`}
            <span className="text-ink-subtle"> · approximate area</span>
          </span>
        </p>
      </header>

      <p className="text-body whitespace-pre-line text-ink">{listing.description}</p>

      <FactSection title="Rent and charges" facts={listing.charges} as={Sub} />
      <FactSection title="The space" facts={listing.space} as={Sub} />
      <FactSection title="Availability" facts={listing.availability} as={Sub} />

      {listing.amenities.length > 0 && (
        <Section title="Amenities" as={Sub}>
          <ul aria-label="Amenities" className="flex flex-wrap gap-1.5">
            {listing.amenities.map((amenity) => (
              <li key={amenity}>
                <InterestTag>{amenity}</InterestTag>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {listing.suitableFor.length > 0 && (
        <Section title="Good fit for" as={Sub}>
          <p className="text-body-sm text-ink">{listing.suitableFor.join(", ")}</p>
        </Section>
      )}

      <FactSection title="House rules" facts={listing.rules} as={Sub} />

      {listing.verification.length > 0 && (
        <Section title="Checks" as={Sub}>
          <VerificationExplainer checks={listing.verification} />
        </Section>
      )}

      <Section title="Listed by" as={Sub}>
        <p className="text-body-sm text-ink">
          {listing.provider.displayName ?? "A member"} · {listing.provider.roleLabel}
        </p>
        <p className="mt-1 text-caption text-ink-muted">
          The role is stated by the person listing. It isn&apos;t a verification.
        </p>
      </Section>

      <p className="flex items-start gap-2 rounded-lg bg-surface-muted p-3 text-caption text-ink-muted">
        <Info aria-hidden="true" className="mt-px size-4 shrink-0 text-primary-700" />
        <span>
          Area only — the exact address is shared by the person listing, later and by choice.
          {listing.availabilityConfirmedOn && (
            <>
              {" "}
              <CalendarCheck aria-hidden="true" className="inline size-3.5 align-[-2px]" />{" "}
              Availability confirmed {formatDate(listing.availabilityConfirmedOn, true)}.
            </>
          )}{" "}
          Never pay a deposit before you&apos;ve seen the place and checked the agreement.
        </span>
      </p>
    </article>
  );
}

function Section({
  title,
  as: Heading,
  children,
}: {
  title: string;
  as: "h2" | "h3";
  children: ReactNode;
}) {
  return (
    <section>
      <Heading className="mb-2 text-subheading font-semibold text-ink">{title}</Heading>
      {children}
    </section>
  );
}

function FactSection({
  title,
  facts,
  as,
}: {
  title: string;
  facts: PublicFact[];
  as: "h2" | "h3";
}) {
  if (facts.length === 0) return null;
  return (
    <Section title={title} as={as}>
      <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {facts.map((fact) => (
          <div key={fact.label} className="flex justify-between gap-3 border-b border-line py-2">
            <dt className="text-body-sm text-ink-muted">{fact.label}</dt>
            <dd className="text-right text-body-sm font-medium break-words text-ink">
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
