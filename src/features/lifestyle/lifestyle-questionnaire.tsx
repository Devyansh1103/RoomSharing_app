"use client";

import { ArrowLeft, ArrowRight, Check, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { LifestyleSummary } from "@/components/product/lifestyle-summary";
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
import { useUnsavedChangesWarning } from "@/features/profile/use-unsaved-changes";
import {
  allowedVisibilities,
  importanceLabel,
  QUESTIONS,
  SECTIONS,
  visibilityLabel,
  type AnswerVisibility,
  type Importance,
  type SectionId,
} from "@/lib/lifestyle/catalog";
import type {
  AnswerSetting,
  AnswerValue,
  LifestyleAnswers,
  OwnerLifestyle,
} from "@/lib/lifestyle/types";
import {
  createLifestyleSchema,
  lifestyleFieldErrors,
  updateLifestyleSchema,
} from "@/lib/lifestyle/validation";
import {
  answerText,
  buildLifestyleSummary,
  computeProgress,
  defaultSetting,
  emptyAnswers,
  isAnswered,
  isDeclined,
} from "@/lib/lifestyle/values";
import { cn } from "@/lib/cn";
import { QuestionField } from "./question-field";

type Step = SectionId | "review";
const STEPS: Step[] = [...SECTIONS.map((s) => s.id), "review"];

const defaultSettings = (): Record<string, AnswerSetting> =>
  Object.fromEntries(QUESTIONS.map((q) => [q.key, defaultSetting(q)]));

/** Answers for the API: incomplete time ranges stay as-is so validation can explain them. */
function apiAnswers(answers: LifestyleAnswers, keys?: string[]) {
  return Object.fromEntries(
    (keys ?? QUESTIONS.map((q) => q.key))
      .filter((key) => keys || isAnswered(answers[key]))
      .map((key) => [key, answers[key]]),
  );
}

function apiSettings(
  answers: LifestyleAnswers,
  settings: Record<string, AnswerSetting>,
  keys?: string[],
) {
  return Object.fromEntries(
    (keys ?? QUESTIONS.map((q) => q.key))
      .filter((key) => isAnswered(answers[key]))
      .map((key) => {
        const q = QUESTIONS.find((x) => x.key === key)!;
        return [
          key,
          {
            visibility: settings[key].visibility,
            ...(q.importance && { importance: settings[key].importance }),
          },
        ];
      }),
  );
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The lifestyle questionnaire: nine short sections plus a review. People can jump to any
 * section, go back without losing answers, skip anything optional, and choose per answer
 * who can see it before saving. Nothing is sent until "Save".
 */
export function LifestyleQuestionnaire({
  initial,
  profileVisibility,
}: {
  initial: OwnerLifestyle | null;
  profileVisibility: "DISCOVERABLE" | "LIMITED" | "HIDDEN";
}) {
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [baseAnswers, setBaseAnswers] = useState<LifestyleAnswers>(
    () => initial?.answers ?? emptyAnswers(),
  );
  const [baseSettings, setBaseSettings] = useState(() => initial?.settings ?? defaultSettings());
  const [answers, setAnswers] = useState<LifestyleAnswers>(baseAnswers);
  const [settings, setSettings] = useState<Record<string, AnswerSetting>>(baseSettings);
  const [step, setStep] = useState<Step>(initial ? "review" : "sleep");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ message: string; conflict?: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  const dirty = !same(answers, baseAnswers) || !same(settings, baseSettings);
  useUnsavedChangesWarning(dirty && !saving);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const progress = computeProgress(answers);
  const index = STEPS.indexOf(step);
  const section = SECTIONS.find((s) => s.id === step);

  function setAnswer(key: string, value: AnswerValue | null) {
    setAnswers((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next[`answers.${key}`];
      return next;
    });
  }
  function setSetting(key: string, patch: Partial<AnswerSetting>) {
    setSettings((previous) => ({ ...previous, [key]: { ...previous[key], ...patch } }));
  }

  function goTo(next: Step) {
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function errorFor(key: string) {
    return errors[`answers.${key}`] ?? errors[`settings.${key}`];
  }

  function firstErrorStep(found: Record<string, string>): Step | null {
    for (const q of QUESTIONS)
      if (found[`answers.${q.key}`] || found[`settings.${q.key}`]) return q.section;
    return null;
  }

  async function save() {
    if (saving) return;
    setProblem(null);
    let body: Record<string, unknown>;
    if (!saved) {
      body = { answers: apiAnswers(answers), settings: apiSettings(answers, settings) };
      const parsed = createLifestyleSchema.safeParse(body);
      if (!parsed.success) return showErrors(lifestyleFieldErrors(parsed.error));
    } else {
      const changedAnswers = QUESTIONS.map((q) => q.key).filter(
        (key) => !same(answers[key], baseAnswers[key]),
      );
      const changedSettings = QUESTIONS.map((q) => q.key).filter(
        (key) => !same(settings[key], baseSettings[key]),
      );
      body = {
        version: saved.version,
        ...(changedAnswers.length > 0 && { answers: apiAnswers(answers, changedAnswers) }),
        ...(changedSettings.length > 0 && {
          settings: apiSettings(answers, settings, changedSettings),
        }),
      };
      if (changedAnswers.length === 0 && changedSettings.length === 0) return;
      const parsed = updateLifestyleSchema.safeParse(body);
      if (!parsed.success) return showErrors(lifestyleFieldErrors(parsed.error));
    }

    setSaving(true);
    const result = saved
      ? await patchJson<{ lifestyle: OwnerLifestyle }>("/api/lifestyle/me", body)
      : await postJson<{ lifestyle: OwnerLifestyle }>("/api/lifestyle", body);
    setSaving(false);
    if (result.ok) {
      apply(result.data.lifestyle);
      toast({ title: "Lifestyle answers saved", tone: "success" });
      router.refresh();
      return;
    }
    if (result.fieldErrors) return showErrors(result.fieldErrors, result.message);
    setProblem({ message: result.message, conflict: result.code === "LIFESTYLE_VERSION_CONFLICT" });
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  function showErrors(found: Record<string, string>, message = "Some answers need attention.") {
    setErrors(found);
    setProblem({ message });
    const target = firstErrorStep(found);
    if (target && target !== step) goTo(target);
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  function apply(lifestyle: OwnerLifestyle) {
    setSaved(lifestyle);
    setBaseAnswers(lifestyle.answers);
    setBaseSettings(lifestyle.settings);
    setAnswers(lifestyle.answers);
    setSettings(lifestyle.settings);
    setErrors({});
  }

  async function loadLatest() {
    const latest = await getJson<{ lifestyle: OwnerLifestyle }>("/api/lifestyle/me");
    if (!latest.ok) {
      setProblem({ message: "We couldn't load the latest version. Please reload the page." });
      return;
    }
    apply(latest.data.lifestyle);
    setProblem(null);
    toast({ title: "Loaded your latest answers" });
  }

  async function deleteAll() {
    setConfirmDelete(false);
    setSaving(true);
    const result = await deleteJson<{ deleted: boolean }>("/api/lifestyle/me");
    setSaving(false);
    if (!result.ok) {
      setProblem({ message: result.message });
      return;
    }
    setSaved(null);
    setBaseAnswers(emptyAnswers());
    setBaseSettings(defaultSettings());
    setAnswers(emptyAnswers());
    setSettings(defaultSettings());
    setStep("sleep");
    toast({ title: "Lifestyle answers deleted", tone: "success" });
    router.refresh();
  }

  const summary = buildLifestyleSummary(answers, settings, profileVisibility);
  const shareable = buildLifestyleSummary(answers, settings, "DISCOVERABLE");

  return (
    <PageContainer>
      <PageHeader
        title={saved ? "Your lifestyle" : "Lifestyle questions"}
        description="How you live day to day, so future roommates can see whether your habits fit. There are no right answers — only the 4 marked required are needed."
      />

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav
          aria-label="Questionnaire sections"
          className="min-w-0 lg:sticky lg:top-6 lg:self-start"
        >
          <div className="mb-3">
            <p className="text-label font-semibold text-ink">
              {progress.answered} of {progress.total} answered
            </p>
            <Meter
              value={progress.answered}
              max={progress.total}
              label="Questions answered"
              valueText={`${progress.answered} of ${progress.total} questions answered`}
            />
            <p className="mt-1.5 text-caption text-ink-muted">
              Required: {progress.requiredAnswered} of {progress.requiredTotal}
            </p>
          </div>
          <ol className="relative flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {STEPS.map((id, i) => {
              const info = progress.sections.find((s) => s.id === id);
              const title =
                id === "review" ? "Review and save" : SECTIONS.find((s) => s.id === id)!.title;
              const current = id === step;
              return (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => goTo(id)}
                    aria-current={current ? "step" : undefined}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-label transition-colors",
                      current
                        ? "bg-primary-50 font-semibold text-primary-800"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink",
                    )}
                  >
                    <span className="whitespace-nowrap lg:whitespace-normal">
                      <span className="sr-only">Section {i + 1}: </span>
                      {title}
                    </span>
                    {info && (
                      <span className="text-caption tabular-nums">
                        {info.answered}/{info.total}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="min-w-0">
          <p className="text-caption font-semibold tracking-wide text-ink-muted uppercase">
            Section {index + 1} of {STEPS.length}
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
              "Check your answers and choose who can see each one. You can change anything later."}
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
              {QUESTIONS.filter((q) => q.section === section.id).map((question) => (
                <QuestionField
                  key={question.key}
                  question={question}
                  value={answers[question.key]}
                  onChange={(value) => setAnswer(question.key, value)}
                  importance={settings[question.key].importance}
                  onImportanceChange={(value) => setSetting(question.key, { importance: value })}
                  error={errorFor(question.key)}
                  disabled={saving}
                />
              ))}
            </div>
          )}

          {step === "review" && (
            <Review
              answers={answers}
              settings={settings}
              onVisibility={(key, visibility) => setSetting(key, { visibility })}
              onEdit={(id) => goTo(id)}
              errors={errors}
              disabled={saving}
            />
          )}

          {step === "review" && (
            <Card tone="sage" className="mt-6 p-5">
              <h3 className="text-subheading font-semibold text-ink">
                What other members will see
              </h3>
              <p className="mt-1 mb-3 text-body-sm text-ink-muted">
                {profileVisibility === "DISCOVERABLE"
                  ? "Only answers set to “On my profile”. Importance levels are never shown."
                  : profileVisibility === "LIMITED"
                    ? "Your profile is Limited, so no lifestyle answers are shown to anyone right now. If you make it Discoverable, these would appear:"
                    : "Your profile is Hidden, so nobody sees it. If you make it Discoverable, these would appear:"}
              </p>
              <LifestyleSummary
                summary={profileVisibility === "DISCOVERABLE" ? summary : shareable}
                variant="full"
                emptyText="Nothing — none of your answers are set to “On my profile”."
              />
            </Card>
          )}

          <div className="mt-8 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <Button
              variant="ghost"
              onClick={() => goTo(STEPS[Math.max(index - 1, 0)])}
              disabled={index === 0 || saving}
              leadingIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
            >
              Back
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              {step !== "review" && (
                <Button
                  variant={dirty || !saved ? "secondary" : "primary"}
                  onClick={() => goTo(STEPS[index + 1])}
                  disabled={saving}
                  trailingIcon={<ArrowRight aria-hidden="true" className="size-4" />}
                >
                  {index === STEPS.length - 2 ? "Review answers" : "Next section"}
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
                      : "Save answers"}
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
                Delete all my lifestyle answers
              </Button>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete all lifestyle answers?"
        description="Every answer, visibility choice and importance level is removed. You can answer again any time."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Keep my answers
            </Button>
            <Button variant="danger" onClick={() => void deleteAll()}>
              Delete answers
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-ink-muted">Your profile itself is not affected.</p>
      </Modal>
    </PageContainer>
  );
}

function Review({
  answers,
  settings,
  onVisibility,
  onEdit,
  errors,
  disabled,
}: {
  answers: LifestyleAnswers;
  settings: Record<string, AnswerSetting>;
  onVisibility: (key: string, visibility: AnswerVisibility) => void;
  onEdit: (section: SectionId) => void;
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  return (
    <div className="mt-6 flex flex-col gap-4">
      {SECTIONS.map((section) => (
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
            {QUESTIONS.filter((q) => q.section === section.id).map((question) => {
              const value = answers[question.key];
              const answered = isAnswered(value);
              const error = errors[`answers.${question.key}`];
              const options = allowedVisibilities(question);
              const importance = settings[question.key].importance as Importance | null;
              return (
                <li
                  key={question.key}
                  className="grid grid-cols-1 gap-2 py-3 md:grid-cols-[minmax(0,1fr)_12rem] md:items-center md:gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-body-sm text-ink-muted">
                      {question.question}
                      {question.required && <span className="text-danger-700"> (required)</span>}
                    </p>
                    <p
                      className={cn(
                        "text-body-sm font-medium",
                        answered ? "text-ink" : "text-ink-subtle",
                      )}
                    >
                      {answered ? answerText(question, value!) : "Skipped"}
                      {answered && isDeclined(value) && (
                        <span className="font-normal text-ink-muted"> — nothing is shared</span>
                      )}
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
                      <Badge tone="sage">{visibilityLabel[options[0]].label} (always)</Badge>
                    ) : (
                      <Select
                        aria-label={`Who can see: ${question.question}`}
                        value={settings[question.key].visibility}
                        disabled={disabled}
                        onChange={(event) =>
                          onVisibility(question.key, event.target.value as AnswerVisibility)
                        }
                        options={options.map((v) => ({
                          value: v,
                          label: visibilityLabel[v].label,
                        }))}
                      />
                    ))}
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
      <p className="text-caption text-ink-muted">
        {Object.entries(visibilityLabel)
          .map(([, v]) => `${v.label}: ${v.description}`)
          .join(" ")}
      </p>
    </div>
  );
}
