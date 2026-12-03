"use client";

import { ArrowLeft, ArrowRight, Check, Lock, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/form-controls";
import { Meter } from "@/components/ui/meter";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteJson, getJson, patchJson, postJson } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { Spinner } from "@/features/auth/spinner";
import { ImportanceControl, QuestionField } from "@/features/lifestyle/question-field";
import { useUnsavedChangesWarning } from "@/features/profile/use-unsaved-changes";
import {
  allowedVisibilities,
  appliesTo,
  FIELDS,
  helpText,
  questionText,
  SECTIONS,
  type Field,
  type HousingContext,
  type SectionId,
  type Visibility,
} from "@/lib/housing/catalog";
import type {
  AmenitiesAnswer,
  FieldSetting,
  HousingAnswers,
  HousingValue,
  LocationAnswer,
  MoveInAnswer,
  OwnerHousing,
  RentAnswer,
} from "@/lib/housing/types";
import { createHousingSchema, updateHousingSchema } from "@/lib/housing/validation";
import {
  answerText,
  buildHousingSummary,
  computeHousingProgress,
  contextOf,
  defaultFieldSetting,
  emptyHousingAnswers,
  isAnswered,
} from "@/lib/housing/values";
import { importanceLabel } from "@/lib/lifestyle/catalog";
import { lifestyleFieldErrors } from "@/lib/lifestyle/validation";
import { cn } from "@/lib/cn";
import {
  AmenityPicker,
  CountInput,
  FieldFrame,
  LocationInput,
  MoneyInput,
  MoveInInput,
  RentInput,
  TextInput,
} from "./housing-fields";

type Step = SectionId | "review";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const visibilityText: Record<Visibility, string> = {
  DISCOVERY: "On my profile",
  MATCHES: "Matches only",
  PRIVATE: "Only me",
};
const IMPORTANCE_PROMPT = "How much does this matter to you?";
const defaultSettings = () =>
  Object.fromEntries(FIELDS.map((f) => [f.key, defaultFieldSetting(f)]));

/**
 * Housing preferences: a guided flow of short sections plus a review. Sections apply to
 * the person's situation (looking for a place vs. having one); nothing is sent until Save.
 */
export function HousingPreferencesFlow({
  initial,
  profileVisibility,
}: {
  initial: OwnerHousing | null;
  profileVisibility: "DISCOVERABLE" | "LIMITED" | "HIDDEN";
}) {
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [base, setBase] = useState<HousingAnswers>(() => initial?.answers ?? emptyHousingAnswers());
  const [baseSettings, setBaseSettings] = useState<Record<string, FieldSetting>>(
    () => initial?.settings ?? defaultSettings(),
  );
  const [answers, setAnswers] = useState<HousingAnswers>(base);
  const [settings, setSettings] = useState(baseSettings);
  const [step, setStep] = useState<Step>(initial ? "review" : "situation");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ message: string; conflict?: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  const context = contextOf(answers);
  const dirty = !same(answers, base) || !same(settings, baseSettings);
  useUnsavedChangesWarning(dirty && !saving);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const visibleSections = SECTIONS.filter((s) =>
    FIELDS.some((f) => f.section === s.id && appliesTo(f, context ?? "SEEKING_PLACE")),
  );
  const steps: Step[] = [...visibleSections.map((s) => s.id), "review"];
  const index = Math.max(steps.indexOf(step), 0);
  const section = SECTIONS.find((s) => s.id === step);
  const progress = computeHousingProgress(answers);

  function setAnswer(key: string, value: HousingValue | null) {
    setAnswers((previous) => {
      let next = { ...previous, [key]: value };
      // Changing the situation clears what no longer applies (the server does the same).
      if (key === "context" && value !== previous.context) {
        for (const f of FIELDS)
          if (!appliesTo(f, value as HousingContext)) next = { ...next, [f.key]: null };
      }
      return next;
    });
    setErrors((previous) => {
      const next = { ...previous };
      delete next[`answers.${key}`];
      return next;
    });
  }
  const setSetting = (key: string, patch: Partial<FieldSetting>) =>
    setSettings((previous) => ({ ...previous, [key]: { ...previous[key], ...patch } }));

  function goTo(next: Step) {
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function applicableKeys() {
    return FIELDS.filter((f) => appliesTo(f, context)).map((f) => f.key);
  }

  function bodyAnswers(keys: string[]) {
    return Object.fromEntries(keys.map((key) => [key, answers[key]]));
  }
  function bodySettings(keys: string[]) {
    return Object.fromEntries(
      keys
        .filter((key) =>
          isAnswered(
            FIELDS.find((f) => f.key === key)!,
            answers[key],
          ),
        )
        .map((key) => {
          const f = FIELDS.find((x) => x.key === key)!;
          return [
            key,
            {
              visibility: settings[key].visibility,
              ...(f.importance && { importance: settings[key].importance }),
            },
          ];
        }),
    );
  }

  function showErrors(found: Record<string, string>, message = "Some answers need attention.") {
    setErrors(found);
    setProblem({ message });
    const firstKey = FIELDS.find((f) => found[`answers.${f.key}`] || found[`settings.${f.key}`]);
    if (firstKey && firstKey.section !== step) goTo(firstKey.section);
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  async function save() {
    if (saving) return;
    setProblem(null);
    let body: Record<string, unknown>;
    if (!saved) {
      const keys = applicableKeys().filter(
        (k) =>
          isAnswered(
            FIELDS.find((f) => f.key === k)!,
            answers[k],
          ) ||
          k === "context" ||
          k === "location",
      );
      body = { answers: bodyAnswers(keys), settings: bodySettings(keys) };
      const parsed = createHousingSchema.safeParse(body);
      if (!parsed.success) return showErrors(lifestyleFieldErrors(parsed.error));
    } else {
      const changedAnswers = FIELDS.map((f) => f.key).filter((k) => !same(answers[k], base[k]));
      const changedSettings = FIELDS.map((f) => f.key).filter(
        (k) => !same(settings[k], baseSettings[k]),
      );
      if (changedAnswers.length === 0 && changedSettings.length === 0) return;
      body = {
        version: saved.version,
        ...(changedAnswers.length > 0 && { answers: bodyAnswers(changedAnswers) }),
        ...(changedSettings.length > 0 && { settings: bodySettings(changedSettings) }),
      };
      const parsed = updateHousingSchema.safeParse(body);
      if (!parsed.success) return showErrors(lifestyleFieldErrors(parsed.error));
    }
    setSaving(true);
    const result = saved
      ? await patchJson<{ housing: OwnerHousing }>("/api/housing-preferences/me", body)
      : await postJson<{ housing: OwnerHousing }>("/api/housing-preferences", body);
    setSaving(false);
    if (result.ok) {
      apply(result.data.housing);
      toast({ title: "Housing preferences saved", tone: "success" });
      router.refresh();
      return;
    }
    if (result.fieldErrors) return showErrors(result.fieldErrors, result.message);
    setProblem({ message: result.message, conflict: result.code === "HOUSING_VERSION_CONFLICT" });
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  function apply(housing: OwnerHousing) {
    setSaved(housing);
    setBase(housing.answers);
    setBaseSettings(housing.settings);
    setAnswers(housing.answers);
    setSettings(housing.settings);
    setErrors({});
    setFormKey((k) => k + 1); // re-initialise text inputs from the saved values
  }

  async function loadLatest() {
    const latest = await getJson<{ housing: OwnerHousing }>("/api/housing-preferences/me");
    if (!latest.ok)
      return setProblem({
        message: "We couldn't load the latest version. Please reload the page.",
      });
    apply(latest.data.housing);
    setProblem(null);
    toast({ title: "Loaded your latest preferences" });
  }

  async function deleteAll() {
    setConfirmDelete(false);
    setSaving(true);
    const result = await deleteJson<{ deleted: boolean }>("/api/housing-preferences/me");
    setSaving(false);
    if (!result.ok) return setProblem({ message: result.message });
    setSaved(null);
    setBase(emptyHousingAnswers());
    setBaseSettings(defaultSettings());
    setAnswers(emptyHousingAnswers());
    setSettings(defaultSettings());
    setFormKey((k) => k + 1);
    setStep("situation");
    toast({ title: "Housing preferences deleted", tone: "success" });
    router.refresh();
  }

  function renderField(f: Field) {
    const value = answers[f.key];
    const title = questionText(f, context);
    const help = helpText(f, context);
    const error = errors[`answers.${f.key}`] ?? errors[`settings.${f.key}`];
    const answered = isAnswered(f, value);
    const importance =
      f.importance && answered ? (
        <ImportanceControl
          value={settings[f.key].importance}
          onChange={(v) => setSetting(f.key, { importance: v })}
          disabled={saving}
          prompt={IMPORTANCE_PROMPT}
        />
      ) : undefined;

    if (f.kind === "single" || f.kind === "multi") {
      return (
        <QuestionField
          key={f.key}
          question={{ ...f, kind: f.kind, question: title, help }}
          value={value as string | string[] | null}
          onChange={(v) => setAnswer(f.key, v as HousingValue | null)}
          importance={settings[f.key].importance}
          onImportanceChange={(v) => setSetting(f.key, { importance: v })}
          error={error}
          disabled={saving}
          importancePrompt={IMPORTANCE_PROMPT}
        />
      );
    }
    const clear = () => setAnswer(f.key, null);
    const frame = (child: React.ReactNode) => (
      <FieldFrame
        key={f.key}
        field={f}
        title={title}
        help={help}
        error={error}
        answered={answered}
        onClear={clear}
        disabled={saving}
        footer={importance}
      >
        {child}
      </FieldFrame>
    );
    switch (f.kind) {
      case "location":
        return frame(
          <LocationInput
            value={value as LocationAnswer | null}
            onChange={(v) => setAnswer(f.key, v)}
            disabled={saving}
          />,
        );
      case "moneyRange":
        return frame(
          <RentInput
            value={value as RentAnswer | null}
            onChange={(v) => setAnswer(f.key, v)}
            context={context ?? "SEEKING_PLACE"}
            disabled={saving}
          />,
        );
      case "money":
        return frame(
          <MoneyInput
            value={value as number | null}
            onChange={(v) => setAnswer(f.key, v)}
            disabled={saving}
          />,
        );
      case "count":
        return frame(
          <CountInput
            field={f}
            value={value as number | null}
            onChange={(v) => setAnswer(f.key, v)}
            disabled={saving}
          />,
        );
      case "text":
        return frame(
          <TextInput
            field={f}
            value={value as string | null}
            onChange={(v) => setAnswer(f.key, v)}
            disabled={saving}
          />,
        );
      case "moveIn":
        return frame(
          <MoveInInput
            value={value as MoveInAnswer | null}
            onChange={(v) => setAnswer(f.key, v)}
            disabled={saving}
          />,
        );
      case "amenities":
        return frame(
          <AmenityPicker
            value={value as AmenitiesAnswer | null}
            onChange={(v) => setAnswer(f.key, v)}
            disabled={saving}
          />,
        );
      default:
        return null;
    }
  }

  const summary = buildHousingSummary(answers, settings, profileVisibility);

  return (
    <PageContainer>
      <PageHeader
        title={saved ? "Your housing preferences" : "Housing preferences"}
        description="What you're looking for — or what you're offering a flatmate. These are your wishes, not a listing. Only your situation, state and city are required."
      />

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Housing sections" className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          <div className="mb-3">
            <p className="text-label font-semibold text-ink">
              {progress.answered} of {progress.total} answered
            </p>
            <Meter
              value={progress.answered}
              max={progress.total}
              label="Preferences answered"
              valueText={`${progress.answered} of ${progress.total} answered`}
            />
            <p className="mt-1.5 text-caption text-ink-muted">
              Required: {progress.requiredAnswered} of {progress.requiredTotal}
            </p>
          </div>
          <ol className="relative flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {steps.map((id, i) => {
              const info = progress.sections.find((s) => s.id === id);
              const title =
                id === "review" ? "Review and save" : SECTIONS.find((s) => s.id === id)!.title;
              const locked = !context && id !== "situation";
              return (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => goTo(id)}
                    disabled={locked}
                    aria-current={id === step ? "step" : undefined}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-label transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                      id === step
                        ? "bg-primary-50 font-semibold text-primary-800"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink",
                    )}
                  >
                    <span className="whitespace-nowrap lg:whitespace-normal">
                      <span className="sr-only">Section {i + 1}: </span>
                      {title}
                    </span>
                    {info && info.total > 0 && (
                      <span className="text-caption tabular-nums">
                        {info.answered}/{info.total}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
          {!context && (
            <p className="mt-2 text-caption text-ink-muted">Choose your situation first.</p>
          )}
        </nav>

        <div className="min-w-0" key={formKey}>
          <p className="text-caption font-semibold tracking-wide text-ink-muted uppercase">
            Section {index + 1} of {steps.length}
          </p>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 text-title font-semibold text-ink outline-none"
          >
            {section?.title ?? "Review and save"}
          </h2>
          <p className="mt-1 text-body-sm text-ink-muted">
            {section?.intro ??
              "Check your preferences and choose who can see each one. You can change anything later."}
          </p>

          {problem && (
            <FormAlert ref={alertRef} tone="error" className="mt-5">
              {problem.message}
              {problem.conflict && (
                <div className="mt-2">
                  <Button size="sm" variant="secondary" onClick={() => void loadLatest()}>
                    Load latest version (discards your unsaved changes)
                  </Button>
                </div>
              )}
            </FormAlert>
          )}

          {section && (
            <div className="mt-6 flex flex-col gap-4">
              {FIELDS.filter(
                (f) =>
                  f.section === section.id &&
                  appliesTo(f, context ?? (section.id === "situation" ? null : "SEEKING_PLACE")),
              ).map(renderField)}
            </div>
          )}

          {step === "review" && (
            <>
              <Review
                answers={answers}
                settings={settings}
                context={context}
                onVisibility={(k, v) => setSetting(k, { visibility: v })}
                onEdit={goTo}
                errors={errors}
                disabled={saving}
              />
              <Card tone="sage" className="mt-6 p-5">
                <h3 className="text-subheading font-semibold text-ink">
                  What other members will see
                </h3>
                <p className="mt-1 mb-3 text-body-sm text-ink-muted">
                  {profileVisibility === "DISCOVERABLE"
                    ? "Only preferences set to “On my profile”, at area level. Importance is never shown."
                    : "Your profile isn't Discoverable, so none of your housing preferences are shown to anyone right now."}
                </p>
                {summary.items.length > 0 ? (
                  <dl className="divide-y divide-line">
                    {summary.items.map((item) => (
                      <div
                        key={item.key}
                        className="grid grid-cols-1 gap-0.5 py-2 sm:grid-cols-2 sm:gap-4"
                      >
                        <dt className="text-body-sm text-ink-muted">{item.question}</dt>
                        <dd className="text-body-sm font-medium text-ink">{item.answer}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-body-sm text-ink-muted">Nothing is shown.</p>
                )}
              </Card>
            </>
          )}

          <div className="mt-8 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <Button
              variant="ghost"
              onClick={() => goTo(steps[Math.max(index - 1, 0)])}
              disabled={index === 0 || saving}
              leadingIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
            >
              Back
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              {step !== "review" && (
                <Button
                  variant={dirty || !saved ? "secondary" : "primary"}
                  onClick={() => goTo(steps[index + 1])}
                  disabled={saving || !context}
                  trailingIcon={<ArrowRight aria-hidden="true" className="size-4" />}
                >
                  {index === steps.length - 2 ? "Review preferences" : "Next section"}
                </Button>
              )}
              {(step === "review" || (saved && dirty)) && (
                <Button
                  onClick={() => void save()}
                  disabled={saving || (Boolean(saved) && !dirty)}
                  leadingIcon={
                    saving ? <Spinner /> : <Check aria-hidden="true" className="size-4" />
                  }
                >
                  {saving
                    ? "Saving…"
                    : saved
                      ? dirty
                        ? "Save changes"
                        : "All changes saved"
                      : "Save preferences"}
                </Button>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <ButtonLink href="/profile" variant="ghost" size="sm">
              {dirty ? "Leave without saving" : "Back to my profile"}
            </ButtonLink>
            {saved && step === "review" && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDelete(true)}
                disabled={saving}
                leadingIcon={<Trash2 aria-hidden="true" className="size-4" />}
              >
                Delete my housing preferences
              </Button>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete your housing preferences?"
        description="All locations, budgets, requirements and their visibility settings are removed. You can set them again any time."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Keep preferences
            </Button>
            <Button variant="danger" onClick={() => void deleteAll()}>
              Delete preferences
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-ink-muted">
          Your profile and lifestyle answers are not affected.
        </p>
      </Modal>
    </PageContainer>
  );
}

function Review({
  answers,
  settings,
  context,
  onVisibility,
  onEdit,
  errors,
  disabled,
}: {
  answers: HousingAnswers;
  settings: Record<string, FieldSetting>;
  context: HousingContext | null;
  onVisibility: (key: string, visibility: Visibility) => void;
  onEdit: (section: SectionId) => void;
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  return (
    <div className="mt-6 flex flex-col gap-4">
      {SECTIONS.map((section) => {
        const fields = FIELDS.filter((f) => f.section === section.id && appliesTo(f, context));
        if (fields.length === 0) return null;
        return (
          <Card key={section.id} className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-subheading font-semibold text-ink">{section.title}</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onEdit(section.id)}
                leadingIcon={<Pencil aria-hidden="true" className="size-3.5" />}
                aria-label={`Edit ${section.title}`}
              >
                Edit
              </Button>
            </div>
            <ul className="mt-2 divide-y divide-line">
              {fields.map((f) => {
                const value = answers[f.key];
                const answered = isAnswered(f, value);
                const options = allowedVisibilities(f);
                const importance = settings[f.key].importance;
                const error = errors[`answers.${f.key}`];
                return (
                  <li
                    key={f.key}
                    className="grid grid-cols-1 gap-2 py-3 md:grid-cols-[minmax(0,1fr)_12rem] md:items-center md:gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-body-sm text-ink-muted">
                        {questionText(f, context)}
                        {f.required && <span className="text-danger-700"> (required)</span>}
                      </p>
                      <p
                        className={cn(
                          "text-body-sm font-medium break-words",
                          answered ? "text-ink" : "text-ink-subtle",
                        )}
                      >
                        {answered ? answerText(f, value!) : "Not specified"}
                      </p>
                      {importance && (
                        <Badge tone="primary" className="mt-1">
                          {importanceLabel[importance].label}
                        </Badge>
                      )}
                      {error && (
                        <p role="alert" className="mt-1 text-caption font-medium text-danger-700">
                          {error}
                        </p>
                      )}
                    </div>
                    {answered &&
                      (options.length === 1 ? (
                        <Badge tone="sage" icon={<Lock />}>
                          {visibilityText[options[0]]} (always)
                        </Badge>
                      ) : (
                        <Select
                          aria-label={`Who can see: ${questionText(f, context)}`}
                          value={settings[f.key].visibility}
                          disabled={disabled}
                          onChange={(event) =>
                            onVisibility(f.key, event.target.value as Visibility)
                          }
                          options={options.map((v) => ({ value: v, label: visibilityText[v] }))}
                        />
                      ))}
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
      <p className="text-caption text-ink-muted">
        On my profile: shown to signed-in members while your profile is Discoverable (areas only,
        never an address), and to your matches. Matches only: shown only to people you&apos;ve
        matched with. Both are used for your compatibility with a match. Only me: never shown, and
        not used for compatibility.
      </p>
    </div>
  );
}
