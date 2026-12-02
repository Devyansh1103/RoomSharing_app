"use client";

import { X } from "lucide-react";
import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import { Checkbox, Input, RadioGroup } from "@/components/ui/form-controls";
import { IMPORTANCE_LEVELS, importanceLabel, type Importance } from "@/lib/lifestyle/catalog";
import type { AnswerValue, TimeRange } from "@/lib/lifestyle/types";
import { isAnswered } from "@/lib/lifestyle/values";
import { cn } from "@/lib/cn";

/**
 * The minimal question shape this control needs. Lifestyle questions (Phase 4) and
 * housing choice fields (Phase 5) both satisfy it.
 */
export interface ChoiceQuestionLike {
  key: string;
  kind: "single" | "multi" | "expectation" | "timeRange";
  question: string;
  help?: string;
  required?: boolean;
  sensitive?: boolean;
  importance?: boolean;
  options?: { value: string; label: string; exclusive?: boolean; retired?: boolean }[];
}

export interface QuestionFieldProps {
  question: ChoiceQuestionLike;
  value: AnswerValue | null;
  onChange: (value: AnswerValue | null) => void;
  importance: Importance | null;
  onImportanceChange: (value: Importance | null) => void;
  error?: string;
  disabled?: boolean;
  /** Wording for the importance control (defaults to the roommate wording). */
  importancePrompt?: string;
}

/** One questionnaire question, rendered by kind, with an optional importance control. */
export function QuestionField({
  question,
  value,
  onChange,
  importance,
  onImportanceChange,
  error,
  disabled,
  importancePrompt,
}: QuestionFieldProps) {
  const id = useId();
  const answered = isAnswered(value);
  const legend = question.required ? `${question.question} (required)` : question.question;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-surface p-4 sm:p-5",
        error ? "border-danger-600" : "border-line",
      )}
      data-question={question.key}
    >
      <div className="flex flex-wrap items-center gap-2">
        {question.required ? (
          <Badge tone="primary">Required</Badge>
        ) : (
          <Badge tone="neutral">Optional</Badge>
        )}
        {question.sensitive && <Badge tone="sage">Private by default</Badge>}
      </div>

      {question.kind === "single" || question.kind === "expectation" ? (
        <RadioGroup
          name={`${id}-${question.key}`}
          legend={legend}
          value={typeof value === "string" ? value : ""}
          onChange={(next) => onChange(next)}
          disabled={disabled}
          options={(question.options ?? [])
            .filter((o) => !o.retired)
            .map((o) => ({ value: o.value, label: o.label }))}
        />
      ) : question.kind === "multi" ? (
        <fieldset className="flex flex-col gap-2" disabled={disabled}>
          <legend className="mb-1 text-label font-semibold text-ink">{legend}</legend>
          {(question.options ?? [])
            .filter((o) => !o.retired)
            .map((option) => {
              const list = Array.isArray(value) ? value : [];
              const checked = list.includes(option.value);
              return (
                <Checkbox
                  key={option.value}
                  label={option.label}
                  checked={checked}
                  onChange={(event) => {
                    let next: string[];
                    if (event.target.checked) {
                      next = option.exclusive
                        ? [option.value]
                        : [
                            ...list.filter(
                              (v) => !question.options?.find((o) => o.value === v)?.exclusive,
                            ),
                            option.value,
                          ];
                    } else {
                      next = list.filter((v) => v !== option.value);
                    }
                    onChange(next.length > 0 ? next : null);
                  }}
                />
              );
            })}
        </fieldset>
      ) : (
        <TimeRangeField
          id={id}
          legend={legend}
          value={value as TimeRange | null}
          onChange={onChange}
          disabled={disabled}
        />
      )}

      {question.help && <p className="text-caption text-ink-muted">{question.help}</p>}

      {error && (
        <p role="alert" className="text-caption font-medium text-danger-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {question.importance && answered ? (
          <ImportanceControl
            value={importance}
            onChange={onImportanceChange}
            disabled={disabled}
            prompt={importancePrompt}
          />
        ) : (
          <span />
        )}
        {!question.required && answered && (
          <button
            type="button"
            onClick={() => onChange(null)}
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

function TimeRangeField({
  id,
  legend,
  value,
  onChange,
  disabled,
}: {
  id: string;
  legend: string;
  value: TimeRange | null;
  onChange: (value: AnswerValue | null) => void;
  disabled?: boolean;
}) {
  const from = value?.from ?? "";
  const to = value?.to ?? "";
  const update = (next: TimeRange) => onChange(next.from === "" && next.to === "" ? null : next);
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="mb-1 text-label font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-caption text-ink-muted" htmlFor={`${id}-from`}>
          From
          <Input
            id={`${id}-from`}
            type="time"
            value={from}
            onChange={(event) => update({ from: event.target.value, to })}
            className="w-36"
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-ink-muted" htmlFor={`${id}-to`}>
          To
          <Input
            id={`${id}-to`}
            type="time"
            value={to}
            onChange={(event) => update({ from, to: event.target.value })}
            className="w-36"
          />
        </label>
      </div>
    </fieldset>
  );
}

/** Must-have / Important / Nice to have / Flexible — click again to unset. */
export function ImportanceControl({
  value,
  onChange,
  disabled,
  prompt = "How much does this matter in a roommate?",
}: {
  value: Importance | null;
  onChange: (value: Importance | null) => void;
  disabled?: boolean;
  /** Question wording; lifestyle uses the default, housing asks about the accommodation. */
  prompt?: string;
}) {
  return (
    <div role="group" aria-label={prompt} className="flex flex-col gap-1.5">
      <span className="text-caption font-semibold text-ink-muted">
        {prompt} <span className="font-normal">(optional)</span>
      </span>
      <div className="flex flex-wrap gap-1.5">
        {IMPORTANCE_LEVELS.map((level) => {
          const on = value === level;
          return (
            <button
              key={level}
              type="button"
              aria-pressed={on}
              title={importanceLabel[level].description}
              disabled={disabled}
              onClick={() => onChange(on ? null : level)}
              className={cn(
                "inline-flex h-9 items-center rounded-full border px-3 text-label font-medium transition-colors",
                on
                  ? "border-primary-600 bg-primary-600 text-ink-inverse"
                  : "border-line-strong bg-surface text-ink hover:border-ink-subtle",
              )}
            >
              {importanceLabel[level].label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
