"use client";

import { Check, X } from "lucide-react";
import { useId } from "react";
import { INTEREST_CATEGORIES, interestCategoryText, PROFILE_LIMITS } from "@/lib/profile/catalog";
import type { InterestOption } from "@/lib/profile/types";
import { cn } from "@/lib/cn";

export interface InterestPickerProps {
  catalog: InterestOption[];
  selected: string[];
  onChange: (slugs: string[]) => void;
  error?: string;
  disabled?: boolean;
}

/**
 * Multi-select interest chips grouped by category. Each chip is a toggle button
 * (aria-pressed), so it works with keyboard and screen readers without extra wiring.
 * Selection order is kept; duplicates are impossible because selection is a set.
 */
export function InterestPicker({
  catalog,
  selected,
  onChange,
  error,
  disabled,
}: InterestPickerProps) {
  const id = useId();
  const max = PROFILE_LIMITS.interestsMax;
  const full = selected.length >= max;
  const bySlug = new Map(catalog.map((interest) => [interest.slug, interest]));
  // Selected interests that are no longer in the catalog (retired) are dropped on save.
  const known = selected.filter((slug) => bySlug.has(slug));

  function toggle(slug: string) {
    if (selected.includes(slug)) onChange(selected.filter((s) => s !== slug));
    else if (!full) onChange([...selected, slug]);
  }

  return (
    <div className="flex flex-col gap-5">
      <div
        className="flex flex-col gap-2 rounded-lg border border-line bg-surface-muted/60 p-3"
        aria-live="polite"
      >
        <p id={`${id}-count`} className="text-label font-semibold text-ink">
          {known.length === 0 ? "No interests chosen yet" : `${known.length} chosen · up to ${max}`}
          {full && <span className="font-normal text-ink-muted"> — that&apos;s the maximum</span>}
        </p>
        {known.length > 0 && (
          <ul aria-label="Chosen interests" className="flex flex-wrap gap-1.5">
            {known.map((slug) => (
              <li key={slug}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => toggle(slug)}
                  aria-label={`Remove ${bySlug.get(slug)?.label}`}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-primary-600 pr-2 pl-3 text-caption font-semibold text-ink-inverse hover:bg-primary-700 disabled:opacity-60"
                >
                  {bySlug.get(slug)?.label}
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {INTEREST_CATEGORIES.map((category) => {
        const options = catalog.filter((interest) => interest.category === category);
        if (options.length === 0) return null;
        return (
          <fieldset key={category} className="flex flex-col gap-2">
            <legend className="mb-1 text-label font-semibold text-ink">
              {interestCategoryText[category]}
            </legend>
            <ul className="flex flex-wrap gap-2">
              {options.map((interest) => {
                const on = selected.includes(interest.slug);
                return (
                  <li key={interest.slug}>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-describedby={error ? `${id}-error` : `${id}-count`}
                      disabled={disabled || (!on && full)}
                      onClick={() => toggle(interest.slug)}
                      className={cn(
                        "inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-body-sm font-medium transition-colors",
                        "disabled:cursor-not-allowed disabled:opacity-50",
                        on
                          ? "border-primary-600 bg-primary-50 text-primary-800"
                          : "border-line-strong bg-surface text-ink hover:border-ink-subtle",
                      )}
                    >
                      {on && <Check aria-hidden="true" className="size-4" />}
                      {interest.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}

      {error && (
        <p id={`${id}-error`} role="alert" className="text-caption font-medium text-danger-700">
          {error}
        </p>
      )}
    </div>
  );
}
