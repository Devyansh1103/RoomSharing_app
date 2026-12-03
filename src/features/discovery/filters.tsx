"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form-controls";
import { Modal } from "@/components/ui/modal";
import { market } from "@/config/market";
import { cn } from "@/lib/cn";
import type { FilterDef, FilterOption } from "@/lib/discovery/catalog";
import {
  filterChips,
  parseFilters,
  toSearchParams,
  withoutChip,
  type FilterChip,
  type FilterValues,
} from "@/lib/discovery/query";
import { formatDate, formatMoney } from "@/lib/format";

/*
 * Discovery filter UI shared by both modes. State lives in the URL (shareable, kept when you
 * open a profile or listing and come back); the server page reads it and the API applies it.
 */

const currencySymbol =
  new Intl.NumberFormat(market.locale, { style: "currency", currency: market.currency })
    .formatToParts(0)
    .find((part) => part.type === "currency")?.value ?? market.currency;

export const formatWholeMoney = (amount: number) =>
  formatMoney({ amountMinor: amount * 100, currency: market.currency });

/** Navigates to the same page with new filters/sort, inside a transition (shows pending UI). */
export function useDiscoveryNavigation(defs: FilterDef[], defaultSort: string) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const navigate = (values: FilterValues, sort: string) => {
    const query = toSearchParams(defs, values, {
      sort: sort === defaultSort ? null : sort,
    }).toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  };
  return { navigate, pending };
}

/** Raw form state: every filter as the string that would appear in the URL. */
type Draft = Record<string, string>;

function toDraft(defs: FilterDef[], values: FilterValues): Draft {
  return Object.fromEntries(toSearchParams(defs, values).entries());
}

export function FilterButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Button
      variant="secondary"
      leadingIcon={<SlidersHorizontal aria-hidden="true" className="size-4" />}
      onClick={onClick}
      aria-label={count > 0 ? `Filters, ${count} active` : undefined}
    >
      Filters
      {count > 0 && (
        <span
          aria-hidden="true"
          className="ml-1 inline-flex size-5 items-center justify-center rounded-full bg-primary-600 text-micro font-bold text-ink-inverse"
        >
          {count}
        </span>
      )}
    </Button>
  );
}

export function FilterModal({
  open,
  onClose,
  title,
  description,
  defs,
  values,
  dynamicOptions = {},
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  defs: FilterDef[];
  values: FilterValues;
  dynamicOptions?: Record<string, FilterOption[]>;
  onApply: (values: FilterValues) => void;
}) {
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(() => toDraft(defs, values));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [wasOpen, setWasOpen] = useState(open);
  // Each time the panel opens, start from the filters currently applied.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(toDraft(defs, values));
      setErrors({});
    }
  }

  const set = (key: string, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const apply = () => {
    // The same parser the server uses, so the panel can't accept what the API would reject.
    const parsed = parseFilters(defs, draft);
    setErrors(parsed.fieldErrors);
    if (Object.keys(parsed.fieldErrors).length === 0) onApply(parsed.values);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => setDraft({})}>
            Reset
          </Button>
          <Button type="submit" form={formId}>
            Show results
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
        className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2"
      >
        {defs.map((def) => (
          <FilterControl
            key={def.key}
            def={def}
            options={
              def.kind === "multi" && def.options.length === 0
                ? (dynamicOptions[def.key] ?? [])
                : undefined
            }
            idPrefix={formId}
            value={draft[def.key] ?? ""}
            error={errors[def.key]}
            onChange={(value) => set(def.key, value)}
          />
        ))}
      </form>
    </Modal>
  );
}

function FilterControl({
  def,
  options: dynamic,
  idPrefix,
  value,
  error,
  onChange,
}: {
  def: FilterDef;
  options?: FilterOption[];
  idPrefix: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const id = `${idPrefix}-${def.key}`;
  const describedBy = error ? `${id}-error` : def.help ? `${id}-helper` : undefined;

  if (def.kind === "multi") {
    const options = dynamic ?? def.options;
    if (options.length === 0) return null;
    const selected = new Set(value ? value.split(",") : []);
    const toggle = (v: string) => {
      const next = new Set(selected);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      onChange(
        options
          .filter((o) => next.has(o.value))
          .map((o) => o.value)
          .join(","),
      );
    };
    return (
      <fieldset className="sm:col-span-2" aria-describedby={describedBy}>
        <legend className="text-label font-semibold text-ink">{def.label}</legend>
        {def.help && (
          <p id={`${id}-helper`} className="mt-0.5 text-caption text-ink-muted">
            {def.help}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected.has(option.value)}
              onClick={() => toggle(option.value)}
              className={cn(
                "inline-flex min-h-9 items-center rounded-full border px-3 py-1 text-label font-medium transition-colors",
                selected.has(option.value)
                  ? "border-primary-600 bg-primary-50 text-primary-800"
                  : "border-line-strong bg-surface text-ink-muted hover:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {error && (
          <p
            id={`${id}-error`}
            role="alert"
            className="mt-1 text-caption font-medium text-danger-700"
          >
            {error}
          </p>
        )}
      </fieldset>
    );
  }

  const label = def.kind === "money" ? `${def.label} (${currencySymbol})` : def.label;
  return (
    <Field id={id} label={label} helper={def.help} error={error} optional>
      {def.kind === "choice" ? (
        <Select
          id={id}
          value={value}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          options={[{ value: "", label: "Any" }, ...def.options]}
        />
      ) : def.kind === "count" ? (
        <Select
          id={id}
          value={value}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          options={[
            { value: "", label: "Any" },
            ...Array.from({ length: Math.min(def.max, 5) - def.min + 1 }, (_, i) => ({
              value: String(def.min + i),
              label: `${def.min + i}+`,
            })),
          ]}
        />
      ) : (
        <Input
          id={id}
          type={def.kind === "date" ? "date" : "text"}
          inputMode={def.kind === "money" ? "numeric" : undefined}
          autoComplete="off"
          maxLength={def.kind === "text" ? def.max : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          value={value}
          onChange={(event) =>
            onChange(
              def.kind === "money" ? event.target.value.replace(/[^\d]/g, "") : event.target.value,
            )
          }
        />
      )}
    </Field>
  );
}

/** The active filters as removable chips, plus "Clear all". */
export function ActiveFilters({
  defs,
  values,
  dynamicOptions,
  onChange,
}: {
  defs: FilterDef[];
  values: FilterValues;
  dynamicOptions?: Record<string, FilterOption[]>;
  onChange: (values: FilterValues) => void;
}) {
  const chips = filterChips(
    defs,
    values,
    formatWholeMoney,
    (iso) => formatDate(iso),
    dynamicOptions,
  );
  if (chips.length === 0) return null;
  const chipKey = (chip: FilterChip) => `${chip.key}:${chip.value ?? ""}`;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Active filters" role="group">
      {chips.map((chip) => (
        <button
          key={chipKey(chip)}
          type="button"
          onClick={() => onChange(withoutChip(values, chip))}
          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-primary-200 bg-primary-50 py-1 pr-2 pl-3 text-caption font-semibold text-primary-800 hover:bg-primary-100"
        >
          {chip.label}
          <X aria-hidden="true" className="size-3.5" />
          <span className="sr-only">(remove filter)</span>
        </button>
      ))}
      <Button variant="ghost" size="sm" onClick={() => onChange({})}>
        Clear all
      </Button>
    </div>
  );
}

export function SortSelect<T extends string>({
  id,
  value,
  options,
  onChange,
}: {
  id: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-label font-semibold text-ink">
        Sort
      </label>
      <Select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        options={options.map((o) => ({ value: o.value, label: o.label }))}
      />
    </div>
  );
}

export const activeFilterCount = (values: FilterValues) =>
  Object.values(values).reduce<number>((sum, v) => sum + (Array.isArray(v) ? v.length : 1), 0);
