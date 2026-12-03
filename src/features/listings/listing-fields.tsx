"use client";

import { Check } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Field, describedBy } from "@/components/ui/field";
import { Checkbox, Input, RadioGroup, Select, Textarea } from "@/components/ui/form-controls";
import { market } from "@/config/market";
import { cn } from "@/lib/cn";
import { REGIONS } from "@/lib/housing/catalog";
import { addDays, todayInMarket } from "@/lib/housing/values";
import {
  AVAILABILITY_MODES,
  FURNISHING,
  LISTING_LIMITS,
  LISTING_TYPES,
  MAINTENANCE_MODES,
  NOTICE_PERIODS,
  PAYMENT_FREQUENCIES,
  PROPERTY_TYPES,
  PROVIDER_ROLES,
  RENT_BASES,
  RULES,
  SUITABLE_FOR,
  UTILITY_MODES,
  type ListingType,
  type Option,
  type SectionId,
} from "@/lib/listings/catalog";
import type { ListingDetails } from "@/lib/listings/types";
import { LEASE_DURATIONS, LISTING_AMENITIES, LISTING_AMENITY_GROUPS } from "@/lib/listings/values";
import { MoneyInput } from "@/features/housing/housing-fields";

export interface SectionProps {
  details: ListingDetails;
  set: (patch: Partial<ListingDetails>) => void;
  setType: (type: ListingType) => void;
  errors: Record<string, string>;
  disabled?: boolean;
}

/* ───────────────────────────── Building blocks ───────────────────────────── */

/** Wraps one field so errors can be located (data-field) and styled consistently. */
function Block({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div data-field={name} className="flex flex-col gap-1.5">
      {children}
    </div>
  );
}

function ErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-caption font-medium text-danger-700">
      {message}
    </p>
  );
}

const choices = (options: Option[]) => options.map((o) => ({ value: o.value, label: o.label }));
const withNone = (options: Option[], label = "Choose…") => [
  { value: "", label },
  ...choices(options),
];

function TextField({
  name,
  label,
  value,
  onChange,
  error,
  helper,
  optional,
  maxLength,
  multiline,
  disabled,
  autoComplete,
}: {
  name: string;
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  error?: string;
  helper?: ReactNode;
  optional?: boolean;
  maxLength: number;
  multiline?: boolean;
  disabled?: boolean;
  autoComplete?: string;
}) {
  const id = useId();
  const length = value?.length ?? 0;
  const control = {
    id,
    value: value ?? "",
    maxLength,
    disabled,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy(id, { helper: helper ?? true, error }),
    onChange: (event: { target: { value: string } }) =>
      onChange(event.target.value === "" ? null : event.target.value),
  };
  return (
    <Block name={name}>
      <Field
        id={id}
        label={label}
        optional={optional}
        error={error}
        helper={
          <>
            {helper && <span className="block">{helper}</span>}
            <span className="tabular-nums">
              {length} / {maxLength}
            </span>
          </>
        }
      >
        {multiline ? (
          <Textarea rows={7} {...control} />
        ) : (
          <Input autoComplete={autoComplete ?? "off"} {...control} />
        )}
      </Field>
    </Block>
  );
}

/** Whole-number input. Unreadable text becomes NaN so validation can explain it. */
function NumberField({
  name,
  label,
  value,
  onChange,
  min,
  max,
  error,
  helper,
  optional,
  disabled,
}: {
  name: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  error?: string;
  helper?: ReactNode;
  optional?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(value === null || Number.isNaN(value) ? "" : String(value));
  return (
    <Block name={name}>
      <Field id={id} label={label} optional={optional} error={error} helper={helper}>
        <Input
          id={id}
          inputMode="numeric"
          value={text}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, { helper, error })}
          className="w-32"
          onChange={(event) => {
            const raw = event.target.value.trim();
            setText(event.target.value);
            onChange(raw === "" ? null : /^\d+$/.test(raw) ? Number(raw) : Number.NaN);
          }}
        />
      </Field>
      <span className="sr-only">
        Allowed range {min} to {max}.
      </span>
    </Block>
  );
}

function SelectField({
  name,
  label,
  value,
  options,
  onChange,
  error,
  helper,
  optional,
  disabled,
}: {
  name: string;
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  onChange: (value: string | null) => void;
  error?: string;
  helper?: ReactNode;
  optional?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <Block name={name}>
      <Field id={id} label={label} optional={optional} error={error} helper={helper}>
        <Select
          id={id}
          value={value ?? ""}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, { helper, error })}
          options={options}
          onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
        />
      </Field>
    </Block>
  );
}

function Radios({
  name,
  legend,
  value,
  options,
  onChange,
  error,
  disabled,
}: {
  name: string;
  legend: string;
  value: string | null;
  options: Option[];
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <Block name={name}>
      <RadioGroup
        name={name}
        legend={legend}
        value={value ?? ""}
        onChange={onChange}
        disabled={disabled}
        options={options.map((o) => ({
          value: o.value,
          label: o.label,
          description: o.description,
        }))}
      />
      <ErrorText message={error} />
    </Block>
  );
}

function MoneyField({
  name,
  label,
  value,
  onChange,
  error,
  helper,
  disabled,
}: {
  name: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  error?: string;
  helper?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <Block name={name}>
      <MoneyInput label={label} value={value} onChange={onChange} disabled={disabled} />
      {helper && !error && <p className="text-caption text-ink-muted">{helper}</p>}
      <ErrorText message={error} />
    </Block>
  );
}

/** Multi-select chips (aria-pressed toggle buttons). */
function Chips({
  options,
  value,
  onChange,
  disabled,
}: {
  options: Option[];
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) {
  const order = options.map((o) => o.value);
  return (
    <ul className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = value.includes(option.value);
        return (
          <li key={option.value}>
            <button
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() =>
                onChange(
                  on
                    ? value.filter((v) => v !== option.value)
                    : [...value, option.value].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
                )
              }
              className={cn(
                "inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-body-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                on
                  ? "border-primary-600 bg-primary-50 text-primary-800"
                  : "border-line-strong bg-surface text-ink hover:border-ink-subtle",
              )}
            >
              {on && <Check aria-hidden="true" className="size-4" />}
              {option.label}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ───────────────────────────── Sections ───────────────────────────── */

function Basics({ details: d, set, setType, errors, disabled }: SectionProps) {
  return (
    <>
      <Radios
        name="listingType"
        legend="What are you listing?"
        value={d.listingType}
        options={LISTING_TYPES}
        onChange={(v) => setType(v as ListingType)}
        error={errors.listingType}
        disabled={disabled}
      />
      <Radios
        name="providerRole"
        legend="How are you connected to this place?"
        value={d.providerRole}
        options={PROVIDER_ROLES}
        onChange={(v) => set({ providerRole: v })}
        error={errors.providerRole}
        disabled={disabled}
      />
      <TextField
        name="title"
        label="Title"
        value={d.title}
        onChange={(title) => set({ title })}
        error={errors.title}
        maxLength={LISTING_LIMITS.titleMax}
        helper="A short, factual summary, e.g. “Bright room with balcony near the metro”."
        disabled={disabled}
      />
      <TextField
        name="description"
        label="Description"
        value={d.description}
        onChange={(description) => set({ description })}
        error={errors.description}
        maxLength={LISTING_LIMITS.descriptionMax}
        multiline
        helper="Describe the place and the household. Don't include phone numbers, emails or links — people contact you through the app."
        disabled={disabled}
      />
    </>
  );
}

function Location({ details: d, set, errors, disabled }: SectionProps) {
  return (
    <>
      <p className="text-caption text-ink-muted">Country: {market.countryName}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField
          name="region"
          label="State or union territory"
          value={d.region}
          options={withNone(REGIONS)}
          onChange={(region) => set({ region })}
          error={errors.region}
          disabled={disabled}
        />
        <TextField
          name="city"
          label="City"
          value={d.city}
          onChange={(city) => set({ city })}
          error={errors.city}
          maxLength={60}
          autoComplete="address-level2"
          disabled={disabled}
        />
      </div>
      <TextField
        name="locality"
        label="Locality or neighbourhood"
        value={d.locality}
        onChange={(locality) => set({ locality })}
        error={errors.locality}
        maxLength={60}
        helper="The area people know it by — not a street or building name."
        disabled={disabled}
      />
      <TextField
        name="landmark"
        label="Nearby landmark"
        optional
        value={d.landmark}
        onChange={(landmark) => set({ landmark })}
        error={errors.landmark}
        maxLength={80}
        helper="A public place nearby, e.g. a metro station. Never your address."
        disabled={disabled}
      />
    </>
  );
}

function Rent({ details: d, set, errors, disabled }: SectionProps) {
  return (
    <>
      <MoneyField
        name="rentMinor"
        label="Monthly rent"
        value={d.rentMinor}
        onChange={(rentMinor) => set({ rentMinor })}
        error={errors.rentMinor}
        disabled={disabled}
      />
      {d.listingType === "ENTIRE_FLAT" ? (
        <Radios
          name="rentBasis"
          legend="This rent is"
          value={d.rentBasis}
          options={RENT_BASES}
          onChange={(v) => set({ rentBasis: v as ListingDetails["rentBasis"] })}
          error={errors.rentBasis}
          disabled={disabled}
        />
      ) : (
        <p data-field="rentBasis" className="text-caption text-ink-muted">
          For a room, the rent is what one person pays each month.
        </p>
      )}
      <Radios
        name="paymentFrequency"
        legend="Rent is paid"
        value={d.paymentFrequency}
        options={PAYMENT_FREQUENCIES}
        onChange={(v) => set({ paymentFrequency: v as ListingDetails["paymentFrequency"] })}
        error={errors.paymentFrequency}
        disabled={disabled}
      />
      <Block name="rentNegotiable">
        <Checkbox
          label="The rent is negotiable"
          checked={d.rentNegotiable}
          disabled={disabled}
          onChange={(event) => set({ rentNegotiable: event.target.checked })}
        />
      </Block>
      <MoneyField
        name="depositMinor"
        label="Security deposit"
        value={d.depositMinor}
        onChange={(depositMinor) => set({ depositMinor })}
        error={errors.depositMinor}
        helper="Enter 0 if there's no deposit."
        disabled={disabled}
      />
      <Radios
        name="maintenance"
        legend="Maintenance"
        value={d.maintenance}
        options={MAINTENANCE_MODES}
        onChange={(v) =>
          set({
            maintenance: v as ListingDetails["maintenance"],
            ...(v !== "SEPARATE" && { maintenanceMinor: null }),
          })
        }
        error={errors.maintenance}
        disabled={disabled}
      />
      {d.maintenance === "SEPARATE" && (
        <MoneyField
          name="maintenanceMinor"
          label="Maintenance per month"
          value={d.maintenanceMinor}
          onChange={(maintenanceMinor) => set({ maintenanceMinor })}
          error={errors.maintenanceMinor}
          disabled={disabled}
        />
      )}
      <Radios
        name="utilities"
        legend="Electricity, water and internet"
        value={d.utilities}
        options={UTILITY_MODES}
        onChange={(v) => set({ utilities: v as ListingDetails["utilities"] })}
        error={errors.utilities}
        disabled={disabled}
      />
      <MoneyField
        name="brokerageMinor"
        label="Brokerage (optional)"
        value={d.brokerageMinor}
        onChange={(brokerageMinor) => set({ brokerageMinor })}
        error={errors.brokerageMinor}
        helper="Leave empty if there's no brokerage."
        disabled={disabled}
      />
      <MoneyField
        name="oneTimeChargesMinor"
        label="Other one-time charges (optional)"
        value={d.oneTimeChargesMinor}
        onChange={(oneTimeChargesMinor) => set({ oneTimeChargesMinor })}
        error={errors.oneTimeChargesMinor}
        helper="For example a move-in or cleaning fee. Leave empty if there are none."
        disabled={disabled}
      />
    </>
  );
}

function Accommodation({ details: d, set, errors, disabled }: SectionProps) {
  const room = d.listingType !== "ENTIRE_FLAT";
  return (
    <>
      <Radios
        name="propertyType"
        legend="Type of building"
        value={d.propertyType}
        options={PROPERTY_TYPES}
        onChange={(propertyType) => set({ propertyType })}
        error={errors.propertyType}
        disabled={disabled}
      />
      <Radios
        name="furnishing"
        legend="Furnishing"
        value={d.furnishing}
        options={FURNISHING}
        onChange={(furnishing) => set({ furnishing })}
        error={errors.furnishing}
        disabled={disabled}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <NumberField
          name="bedrooms"
          label="Bedrooms in the whole place"
          value={d.bedrooms}
          min={1}
          max={LISTING_LIMITS.bedroomsMax}
          onChange={(bedrooms) => set({ bedrooms })}
          error={errors.bedrooms}
          disabled={disabled}
        />
        <NumberField
          name="bathrooms"
          label="Bathrooms"
          value={d.bathrooms}
          min={1}
          max={LISTING_LIMITS.bathroomsMax}
          onChange={(bathrooms) => set({ bathrooms })}
          error={errors.bathrooms}
          disabled={disabled}
        />
        <NumberField
          name="floor"
          label="Floor"
          optional
          value={d.floor}
          min={0}
          max={LISTING_LIMITS.floorMax}
          onChange={(floor) => set({ floor })}
          error={errors.floor}
          helper="0 for the ground floor."
          disabled={disabled}
        />
        <NumberField
          name="maxOccupants"
          label="People the whole place can house"
          value={d.maxOccupants}
          min={1}
          max={LISTING_LIMITS.occupantsMax}
          onChange={(maxOccupants) => set({ maxOccupants })}
          error={errors.maxOccupants}
          disabled={disabled}
        />
        {room && (
          <NumberField
            name="currentOccupants"
            label="People living there now"
            value={d.currentOccupants}
            min={0}
            max={LISTING_LIMITS.occupantsMax - 1}
            onChange={(currentOccupants) => set({ currentOccupants })}
            error={errors.currentOccupants}
            helper="0 if nobody lives there yet."
            disabled={disabled}
          />
        )}
        {d.listingType === "PRIVATE_ROOM" && (
          <NumberField
            name="availableRooms"
            label="Rooms available"
            value={d.availableRooms}
            min={1}
            max={LISTING_LIMITS.bedroomsMax}
            onChange={(availableRooms) => set({ availableRooms })}
            error={errors.availableRooms}
            disabled={disabled}
          />
        )}
        {d.listingType === "SHARED_ROOM" && (
          <>
            <NumberField
              name="roomCapacity"
              label="People who share the bedroom"
              value={d.roomCapacity}
              min={LISTING_LIMITS.roomCapacityMin}
              max={LISTING_LIMITS.roomCapacityMax}
              onChange={(roomCapacity) => set({ roomCapacity })}
              error={errors.roomCapacity}
              helper="When every bed is taken."
              disabled={disabled}
            />
            <NumberField
              name="availableBeds"
              label="Beds available in it"
              value={d.availableBeds}
              min={1}
              max={LISTING_LIMITS.roomCapacityMax}
              onChange={(availableBeds) => set({ availableBeds })}
              error={errors.availableBeds}
              disabled={disabled}
            />
          </>
        )}
      </div>
    </>
  );
}

function Amenities({ details: d, set, errors, disabled }: SectionProps) {
  return (
    <Block name="amenities">
      <div className="flex flex-col gap-5">
        {LISTING_AMENITY_GROUPS.map((group) => (
          <fieldset key={group.id} className="flex flex-col gap-2" disabled={disabled}>
            <legend className="mb-1 text-label font-semibold text-ink">{group.title}</legend>
            <Chips
              options={LISTING_AMENITIES.filter((a) => a.group === group.id)}
              value={d.amenities.filter((a) =>
                LISTING_AMENITIES.some((x) => x.value === a && x.group === group.id),
              )}
              onChange={(chosen) => {
                const others = d.amenities.filter(
                  (a) => !LISTING_AMENITIES.some((x) => x.value === a && x.group === group.id),
                );
                const order = LISTING_AMENITIES.map((a) => a.value);
                set({
                  amenities: [...others, ...chosen].sort(
                    (a, b) => order.indexOf(a) - order.indexOf(b),
                  ),
                });
              }}
              disabled={disabled}
            />
          </fieldset>
        ))}
      </div>
      <ErrorText message={errors.amenities} />
    </Block>
  );
}

function Household({ details: d, set, errors, disabled }: SectionProps) {
  return (
    <>
      <Block name="suitableFor">
        <fieldset className="flex flex-col gap-2" disabled={disabled}>
          <legend className="mb-1 text-label font-semibold text-ink">
            Good fit for <span className="font-normal text-ink-muted">(optional)</span>
          </legend>
          <Chips
            options={SUITABLE_FOR}
            value={d.suitableFor}
            onChange={(suitableFor) => set({ suitableFor })}
            disabled={disabled}
          />
        </fieldset>
        <ErrorText message={errors.suitableFor} />
      </Block>
      <div data-field="rules" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {RULES.map((rule) => (
          <SelectField
            key={rule.key}
            name={`rules.${rule.key}`}
            label={rule.question}
            optional
            value={d.rules[rule.key] ?? null}
            options={withNone(rule.options, "Not stated")}
            onChange={(value) => {
              const rules = { ...d.rules };
              if (value === null) delete rules[rule.key];
              else rules[rule.key] = value;
              set({ rules });
            }}
            disabled={disabled}
          />
        ))}
      </div>
      <ErrorText message={errors.rules} />
      <p className="text-caption text-ink-muted">
        Rules are about how the home works, never about who someone is. Preferences about religion,
        caste, community, diet or marital status aren&apos;t allowed.
      </p>
    </>
  );
}

function Availability({ details: d, set, errors, disabled }: SectionProps) {
  const today = todayInMarket();
  return (
    <>
      <Radios
        name="availability"
        legend="When can someone move in?"
        value={d.availability}
        options={AVAILABILITY_MODES}
        onChange={(v) =>
          set({
            availability: v as ListingDetails["availability"],
            ...(v !== "FROM_DATE" && { availableFrom: null }),
          })
        }
        error={errors.availability}
        disabled={disabled}
      />
      {d.availability === "FROM_DATE" && (
        <DateField
          value={d.availableFrom}
          min={today}
          max={addDays(today, LISTING_LIMITS.availabilityHorizonDays)}
          onChange={(availableFrom) => set({ availableFrom })}
          error={errors.availableFrom}
          disabled={disabled}
        />
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <NumberField
          name="minimumStayMonths"
          label="Minimum stay (months)"
          optional
          value={d.minimumStayMonths}
          min={0}
          max={LISTING_LIMITS.minimumStayMonthsMax}
          onChange={(minimumStayMonths) => set({ minimumStayMonths })}
          error={errors.minimumStayMonths}
          helper="0 if there's no minimum."
          disabled={disabled}
        />
        <SelectField
          name="leaseDuration"
          label="Ideal length of stay"
          optional
          value={d.leaseDuration}
          options={withNone(LEASE_DURATIONS, "Not stated")}
          onChange={(leaseDuration) => set({ leaseDuration })}
          error={errors.leaseDuration}
          disabled={disabled}
        />
        <SelectField
          name="noticePeriodDays"
          label="Notice period to move out"
          optional
          value={d.noticePeriodDays === null ? null : String(d.noticePeriodDays)}
          options={withNone(NOTICE_PERIODS, "Not stated")}
          onChange={(v) => set({ noticePeriodDays: v === null ? null : Number(v) })}
          error={errors.noticePeriodDays}
          disabled={disabled}
        />
      </div>
    </>
  );
}

function DateField({
  value,
  min,
  max,
  onChange,
  error,
  disabled,
}: {
  value: string | null;
  min: string;
  max: string;
  onChange: (value: string | null) => void;
  error?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <Block name="availableFrom">
      <Field id={id} label="Available from" error={error}>
        <Input
          id={id}
          type="date"
          min={min}
          max={max}
          value={value ?? ""}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, { error })}
          className="sm:w-56"
          onChange={(event) => onChange(event.target.value || null)}
        />
      </Field>
    </Block>
  );
}

export const SECTION_FIELDS: Record<
  Exclude<SectionId, "photos">,
  (p: SectionProps) => ReactNode
> = {
  basics: Basics,
  location: Location,
  rent: Rent,
  accommodation: Accommodation,
  amenities: Amenities,
  household: Household,
  availability: Availability,
};
