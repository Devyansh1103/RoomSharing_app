"use client";

import { useId } from "react";
import { describedBy, Field } from "@/components/ui/field";
import { Input, RadioGroup, Textarea } from "@/components/ui/form-controls";
import {
  OCCUPATION_CATEGORIES,
  occupationCategoryText,
  PROFILE_LIMITS,
  PROFILE_PROMPTS,
  PROFILE_VISIBILITIES,
  visibilityText,
  type OccupationCategoryValue,
  type ProfileVisibilityValue,
  type PromptKey,
} from "@/lib/profile/catalog";
import type { ProfileDraft } from "../draft";

type Errors = Partial<Record<string, string>>;

interface SectionProps {
  draft: ProfileDraft;
  update: <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => void;
  errors: Errors;
  disabled?: boolean;
}

function Counter({ id, value, max }: { id: string; value: string; max: number }) {
  return (
    <p id={id} className="text-right text-caption text-ink-muted">
      {value.length} / {max}
    </p>
  );
}

/** Display name, occupation category and role/field of study. */
export function BasicsFields({ draft, update, errors, disabled }: SectionProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-5">
      <Field
        id={`${id}-name`}
        label="Display name"
        helper="How you'd like to appear to others — your first name or a nickname is fine."
        error={errors.displayName}
      >
        <Input
          id={`${id}-name`}
          name="displayName"
          autoComplete="given-name"
          maxLength={PROFILE_LIMITS.displayName}
          value={draft.displayName}
          onChange={(event) => update("displayName", event.target.value)}
          aria-invalid={errors.displayName ? true : undefined}
          aria-describedby={describedBy(`${id}-name`, { helper: true, error: errors.displayName })}
          disabled={disabled}
        />
      </Field>

      <div className="flex flex-col gap-1.5">
        <RadioGroup
          name={`${id}-occupation`}
          legend="What best describes you?"
          value={draft.occupationCategory}
          onChange={(value) => update("occupationCategory", value as OccupationCategoryValue)}
          disabled={disabled}
          options={OCCUPATION_CATEGORIES.map((value) => ({
            value,
            label: occupationCategoryText[value],
          }))}
        />
        {errors.occupationCategory && (
          <p role="alert" className="text-caption font-medium text-danger-700">
            {errors.occupationCategory}
          </p>
        )}
      </div>

      <Field
        id={`${id}-title`}
        label="Role or field of study"
        optional
        helper="For example “UX researcher” or “B.Tech, computer science”. No need to name your employer or college."
        error={errors.occupationTitle}
      >
        <Input
          id={`${id}-title`}
          name="occupationTitle"
          maxLength={PROFILE_LIMITS.occupationTitle}
          value={draft.occupationTitle}
          onChange={(event) => update("occupationTitle", event.target.value)}
          aria-invalid={errors.occupationTitle ? true : undefined}
          aria-describedby={describedBy(`${id}-title`, {
            helper: true,
            error: errors.occupationTitle,
          })}
          disabled={disabled}
        />
      </Field>
    </div>
  );
}

/** Bio and the optional about-me prompts. */
export function AboutFields({ draft, update, errors, disabled }: SectionProps) {
  const id = useId();
  const setPrompt = (key: PromptKey, value: string) =>
    update("prompts", { ...draft.prompts, [key]: value });
  return (
    <div className="flex flex-col gap-5">
      <Field
        id={`${id}-bio`}
        label="Tell others a little about yourself"
        optional
        helper="A few friendly lines: what you do, how you like to live, what you're looking for."
        error={errors.bio}
      >
        <Textarea
          id={`${id}-bio`}
          name="bio"
          rows={5}
          maxLength={PROFILE_LIMITS.bio}
          value={draft.bio}
          onChange={(event) => update("bio", event.target.value)}
          aria-invalid={errors.bio ? true : undefined}
          aria-describedby={`${describedBy(`${id}-bio`, { helper: true, error: errors.bio })} ${id}-bio-count`}
          disabled={disabled}
        />
        <Counter id={`${id}-bio-count`} value={draft.bio} max={PROFILE_LIMITS.bio} />
      </Field>

      <div className="flex flex-col gap-1">
        <h3 className="text-label font-semibold text-ink">About-me questions</h3>
        <p className="text-caption text-ink-muted">
          Optional — answer any that feel right. Skip the rest.
        </p>
      </div>
      {PROFILE_PROMPTS.map((prompt) => {
        const fieldId = `${id}-prompt-${prompt.key}`;
        return (
          <Field key={prompt.key} id={fieldId} label={prompt.question} optional>
            <Textarea
              id={fieldId}
              name={`prompt-${prompt.key}`}
              rows={3}
              maxLength={PROFILE_LIMITS.promptAnswer}
              value={draft.prompts[prompt.key]}
              onChange={(event) => setPrompt(prompt.key, event.target.value)}
              aria-describedby={`${fieldId}-count`}
              disabled={disabled}
            />
            <Counter
              id={`${fieldId}-count`}
              value={draft.prompts[prompt.key]}
              max={PROFILE_LIMITS.promptAnswer}
            />
          </Field>
        );
      })}
      {errors.prompts && (
        <p role="alert" className="text-caption font-medium text-danger-700">
          {errors.prompts}
        </p>
      )}
    </div>
  );
}

/** Profile visibility (decision D32), with the exact rule spelled out for the selection. */
export function VisibilityFields({
  value,
  onChange,
  disabled,
}: {
  value: ProfileVisibilityValue;
  onChange: (value: ProfileVisibilityValue) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-4">
      <RadioGroup
        name={`${id}-visibility`}
        legend="Who can see your profile?"
        value={value}
        onChange={(next) => onChange(next as ProfileVisibilityValue)}
        disabled={disabled}
        options={PROFILE_VISIBILITIES.map((option) => ({
          value: option,
          label: visibilityText[option].label,
          description: visibilityText[option].summary,
        }))}
      />
      <p className="rounded-lg border border-line bg-surface-muted/60 p-3 text-body-sm text-ink-muted">
        <span className="font-semibold text-ink">{visibilityText[value].label}: </span>
        {visibilityText[value].detail} Your email, phone number and account details are never shown
        to anyone.
      </p>
    </div>
  );
}
