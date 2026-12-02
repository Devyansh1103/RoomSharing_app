"use client";

import { Check, Plus, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, RadioGroup, Select } from "@/components/ui/form-controls";
import { market } from "@/config/market";
import {
  AMENITIES,
  AMENITY_GROUPS,
  LOCALITY_LIMIT,
  MOVE_IN_MODES,
  REGIONS,
  RENT_BASES,
  type Field,
  type HousingContext,
  type Importance,
} from "@/lib/housing/catalog";
import type {
  AmenitiesAnswer,
  HousingValue,
  LocationAnswer,
  MoveInAnswer,
  RentAnswer,
} from "@/lib/housing/types";
import { addDays, MOVE_IN_HORIZON, todayInMarket } from "./dates";
import { importanceLabel, IMPORTANCE_LEVELS } from "@/lib/lifestyle/catalog";
import { cn } from "@/lib/cn";

/** Shared frame for one preference: badge, legend/label, help, error, clear. */
export function FieldFrame({
  field,
  title,
  help,
  error,
  answered,
  onClear,
  disabled,
  children,
  footer,
}: {
  field: Field;
  title: string;
  help?: string;
  error?: string;
  answered: boolean;
  onClear?: () => void;
  disabled?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div
      data-field={field.key}
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-surface p-4 sm:p-5",
        error ? "border-danger-600" : "border-line",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {field.required ? (
          <Badge tone="primary">Required</Badge>
        ) : (
          <Badge tone="neutral">Optional</Badge>
        )}
        {field.health && <Badge tone="sage">Always private</Badge>}
      </div>
      <p className="text-label font-semibold text-ink">
        {title}
        {field.required && <span className="sr-only"> (required)</span>}
      </p>
      {children}
      {help && <p className="text-caption text-ink-muted">{help}</p>}
      {error && (
        <p role="alert" className="text-caption font-medium text-danger-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {footer ?? <span />}
        {onClear && !field.required && answered && (
          <button
            type="button"
            onClick={onClear}
            disabled={disabled}
            className="inline-flex items-center gap-1 rounded-sm text-label font-semibold text-ink-muted underline-offset-2 hover:text-ink hover:underline"
          >
            <X aria-hidden="true" className="size-3.5" />
            Clear answer
          </button>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── Location ───────────────────────────── */

export function LocationInput({
  value,
  onChange,
  disabled,
}: {
  value: LocationAnswer | null;
  onChange: (value: LocationAnswer) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const current: LocationAnswer = value ?? { region: "", city: "", localities: [] };
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<string | null>(null);

  function addLocality() {
    const name = draft.trim().replace(/\s+/g, " ");
    if (name.length < 2) return setNote("Enter a locality name.");
    if (current.localities.some((l) => l.toLowerCase() === name.toLowerCase())) {
      return setNote(`${name} is already in your list.`);
    }
    if (current.localities.length >= LOCALITY_LIMIT)
      return setNote(`You can add up to ${LOCALITY_LIMIT} localities.`);
    onChange({ ...current, localities: [...current.localities, name] });
    setDraft("");
    setNote(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-caption text-ink-muted">Country: {market.countryName}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label
          className="flex flex-col gap-1.5 text-label font-semibold text-ink"
          htmlFor={`${id}-region`}
        >
          State or union territory
          <Select
            id={`${id}-region`}
            value={current.region}
            disabled={disabled}
            onChange={(event) => onChange({ ...current, region: event.target.value })}
            options={[
              { value: "", label: "Choose…" },
              ...REGIONS.map((r) => ({ value: r.value, label: r.label })),
            ]}
          />
        </label>
        <label
          className="flex flex-col gap-1.5 text-label font-semibold text-ink"
          htmlFor={`${id}-city`}
        >
          City
          <Input
            id={`${id}-city`}
            value={current.city}
            maxLength={60}
            autoComplete="address-level2"
            disabled={disabled}
            onChange={(event) => onChange({ ...current, city: event.target.value })}
          />
        </label>
      </div>
      <div className="flex flex-col gap-2">
        <label className="text-label font-semibold text-ink" htmlFor={`${id}-locality`}>
          Localities{" "}
          <span className="font-normal text-ink-muted">(optional, up to {LOCALITY_LIMIT})</span>
        </label>
        <div className="flex gap-2">
          <Input
            id={`${id}-locality`}
            value={draft}
            maxLength={60}
            placeholder="e.g. a neighbourhood name"
            disabled={disabled || current.localities.length >= LOCALITY_LIMIT}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addLocality();
              }
            }}
          />
          <Button
            variant="secondary"
            onClick={addLocality}
            disabled={disabled || current.localities.length >= LOCALITY_LIMIT}
            leadingIcon={<Plus aria-hidden="true" className="size-4" />}
          >
            Add
          </Button>
        </div>
        {note && (
          <p role="status" className="text-caption text-ink-muted">
            {note}
          </p>
        )}
        {current.localities.length > 0 && (
          <ul aria-label="Chosen localities" className="flex flex-wrap gap-1.5">
            {current.localities.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onChange({
                      ...current,
                      localities: current.localities.filter((l) => l !== name),
                    })
                  }
                  aria-label={`Remove ${name}`}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-primary-600 pr-2 pl-3 text-caption font-semibold text-ink-inverse hover:bg-primary-700"
                >
                  {name}
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── Money ───────────────────────────── */

/** Whole-rupee input; the value is paise. Non-numbers produce NaN so validation can explain. */
function RupeeInput({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (minor: number | null) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState(value === null ? "" : String(value / 100));
  return (
    <label className="flex flex-col gap-1.5 text-caption text-ink-muted" htmlFor={id}>
      {label}
      <Input
        id={id}
        inputMode="numeric"
        value={text}
        disabled={disabled}
        leadingIcon={<span className="text-body-sm font-semibold">{market.currencySymbol}</span>}
        onChange={(event) => {
          const raw = event.target.value.replace(/[,\s]/g, "");
          setText(event.target.value);
          if (raw === "") return onChange(null);
          onChange(/^-?\d+(\.\d+)?$/.test(raw) ? Math.round(Number(raw) * 100) : Number.NaN);
        }}
        className="sm:w-44"
      />
    </label>
  );
}

export function MoneyInput({
  value,
  onChange,
  disabled,
  label = "Amount",
}: {
  value: number | null;
  onChange: (minor: number | null) => void;
  disabled?: boolean;
  label?: string;
}) {
  const id = useId();
  return <RupeeInput id={id} label={label} value={value} onChange={onChange} disabled={disabled} />;
}

export function RentInput({
  value,
  onChange,
  context,
  disabled,
}: {
  value: RentAnswer | null;
  onChange: (value: RentAnswer | null) => void;
  context: HousingContext;
  disabled?: boolean;
}) {
  const id = useId();
  const basis = context === "HAVE_PLACE" ? "PER_PERSON" : (value?.basis ?? "PER_PERSON");
  const update = (patch: Partial<RentAnswer>) => {
    const next = {
      min: value?.min ?? null,
      max: value?.max ?? (Number.NaN as number),
      basis,
      ...patch,
    };
    onChange(next.min === null && Number.isNaN(next.max) ? null : next);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <RupeeInput
          id={`${id}-min`}
          label="Minimum (optional)"
          value={value?.min ?? null}
          onChange={(min) => update({ min })}
          disabled={disabled}
        />
        <RupeeInput
          id={`${id}-max`}
          label="Maximum"
          value={value && !Number.isNaN(value.max) ? value.max : null}
          onChange={(max) => update({ max: max ?? Number.NaN })}
          disabled={disabled}
        />
      </div>
      {context === "SEEKING_PLACE" ? (
        <RadioGroup
          name={`${id}-basis`}
          legend="This amount is"
          value={basis}
          onChange={(next) => update({ basis: next as RentAnswer["basis"] })}
          disabled={disabled}
          options={RENT_BASES.map((b) => ({ value: b.value, label: b.label }))}
        />
      ) : (
        <p className="text-caption text-ink-muted">This is the flatmate&apos;s share per month.</p>
      )}
    </div>
  );
}

/* ───────────────────────────── Count / text ───────────────────────────── */

export function CountInput({
  field,
  value,
  onChange,
  disabled,
}: {
  field: Field;
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className="flex flex-col gap-1.5 text-caption text-ink-muted" htmlFor={id}>
      {field.min}–{field.max}
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={field.min}
        max={field.max}
        value={value ?? ""}
        disabled={disabled}
        className="w-28"
        onChange={(event) =>
          onChange(event.target.value === "" ? null : Number(event.target.value))
        }
      />
    </label>
  );
}

export function TextInput({
  field,
  value,
  onChange,
  disabled,
}: {
  field: Field;
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
}) {
  return (
    <Input
      aria-label={field.question}
      value={value ?? ""}
      maxLength={field.maxLength}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
    />
  );
}

/* ───────────────────────────── Move-in ───────────────────────────── */

export function MoveInInput({
  value,
  onChange,
  disabled,
}: {
  value: MoveInAnswer | null;
  onChange: (value: MoveInAnswer | null) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const today = todayInMarket();
  return (
    <div className="flex flex-col gap-4">
      <RadioGroup
        name={`${id}-mode`}
        legend="Move-in"
        hideLegend
        value={value?.mode ?? ""}
        disabled={disabled}
        onChange={(mode) =>
          onChange({
            mode: mode as MoveInAnswer["mode"],
            earliest: mode === "FROM_DATE" ? (value?.earliest ?? null) : null,
            latest: mode === "FROM_DATE" ? (value?.latest ?? null) : null,
          })
        }
        options={MOVE_IN_MODES.map((m) => ({ value: m.value, label: m.label }))}
      />
      {value?.mode === "FROM_DATE" && (
        <div className="flex flex-wrap gap-3">
          <label
            className="flex flex-col gap-1.5 text-caption text-ink-muted"
            htmlFor={`${id}-earliest`}
          >
            Earliest
            <Input
              id={`${id}-earliest`}
              type="date"
              min={today}
              max={addDays(today, MOVE_IN_HORIZON)}
              value={value.earliest ?? ""}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, earliest: event.target.value || null })}
            />
          </label>
          <label
            className="flex flex-col gap-1.5 text-caption text-ink-muted"
            htmlFor={`${id}-latest`}
          >
            Latest (optional)
            <Input
              id={`${id}-latest`}
              type="date"
              min={value.earliest ?? today}
              max={addDays(today, MOVE_IN_HORIZON)}
              value={value.latest ?? ""}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, latest: event.target.value || null })}
            />
          </label>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────── Amenities ───────────────────────────── */

/**
 * Grouped amenity chips with an optional importance per chosen amenity, plus an explicit
 * "no particular requirements" choice. Reusable: the catalog lives in lib/housing/catalog.
 */
export function AmenityPicker({
  value,
  onChange,
  disabled,
}: {
  value: AmenitiesAnswer | null;
  onChange: (value: AmenitiesAnswer | null) => void;
  disabled?: boolean;
}) {
  const current = value ?? { noPreference: false, items: [] };
  const chosen = new Map(current.items.map((i) => [i.amenity, i.importance]));
  const order = AMENITIES.map((a) => a.value);

  function toggle(amenity: string) {
    const items = chosen.has(amenity)
      ? current.items.filter((i) => i.amenity !== amenity)
      : [...current.items, { amenity, importance: null }].sort(
          (a, b) => order.indexOf(a.amenity) - order.indexOf(b.amenity),
        );
    onChange(items.length > 0 ? { noPreference: false, items } : null);
  }

  function setImportance(amenity: string, importance: Importance | null) {
    onChange({
      noPreference: false,
      items: current.items.map((i) => (i.amenity === amenity ? { ...i, importance } : i)),
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <Checkbox
        label="No particular requirements"
        description="Any amenities are fine — this isn't read as “none wanted”."
        checked={current.noPreference}
        disabled={disabled}
        onChange={(event) =>
          onChange(event.target.checked ? { noPreference: true, items: [] } : null)
        }
      />
      {AMENITY_GROUPS.map((group) => (
        <fieldset
          key={group.id}
          className="flex flex-col gap-2"
          disabled={disabled || current.noPreference}
        >
          <legend className="mb-1 text-label font-semibold text-ink">{group.title}</legend>
          <ul className="flex flex-wrap gap-2">
            {AMENITIES.filter((a) => a.group === group.id && !a.retired).map((amenity) => {
              const on = chosen.has(amenity.value);
              return (
                <li key={amenity.value}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(amenity.value)}
                    className={cn(
                      "inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-body-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                      on
                        ? "border-primary-600 bg-primary-50 text-primary-800"
                        : "border-line-strong bg-surface text-ink hover:border-ink-subtle",
                    )}
                  >
                    {on && <Check aria-hidden="true" className="size-4" />}
                    {amenity.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
      {current.items.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface-muted/60 p-3">
          <p className="text-label font-semibold text-ink">
            How much does each one matter? (optional)
          </p>
          <ul className="divide-y divide-line">
            {current.items.map((item) => {
              const label = AMENITIES.find((a) => a.value === item.amenity)?.label ?? item.amenity;
              return (
                <li
                  key={item.amenity}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span className="text-body-sm text-ink">{label}</span>
                  <Select
                    aria-label={`How much ${label} matters`}
                    value={item.importance ?? ""}
                    disabled={disabled}
                    className="w-44"
                    onChange={(event) =>
                      setImportance(item.amenity, (event.target.value || null) as Importance | null)
                    }
                    options={[
                      { value: "", label: "Not specified" },
                      ...IMPORTANCE_LEVELS.map((l) => ({
                        value: l,
                        label: importanceLabel[l].label,
                      })),
                    ]}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export type { HousingValue };
