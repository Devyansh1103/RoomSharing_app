"use client";

import { ArrowLeft, ArrowRight, Check, CircleAlert, Eye, Pencil, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ListingStatusBadge } from "@/components/product/details";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { getJson, patchJson } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { Spinner } from "@/features/auth/spinner";
import { useUnsavedChangesWarning } from "@/features/profile/use-unsaved-changes";
import { cn } from "@/lib/cn";
import { FIELD_SECTION, SECTIONS, type ListingType, type SectionId } from "@/lib/listings/catalog";
import type { ListingDetails, OwnerListing } from "@/lib/listings/types";
import { listingFieldErrors, updateListingSchema } from "@/lib/listings/validation";
import {
  buildPublicListing,
  consistencyProblems,
  DETAIL_KEYS,
  submissionProblems,
  withListingType,
} from "@/lib/listings/values";
import { currentListingOf, useListingCommands } from "./listing-actions";
import { SECTION_FIELDS } from "./listing-fields";
import { ListingPhotos } from "./listing-photos";
import { PublicListingView } from "./public-listing-view";

type Step = SectionId | "review";
const STEPS: Step[] = [...SECTIONS.map((s) => s.id), "review"];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const live = (listing: OwnerListing) => listing.status === "ACTIVE" || listing.status === "PAUSED";

/**
 * The listing editor: short sections, a review step with a preview, and submission. Text
 * changes are saved with "Save" (only changed fields are sent, with the version for
 * conflict detection); photo changes are saved immediately.
 */
export function ListingEditor({ initial }: { initial: OwnerListing }) {
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [details, setDetails] = useState<ListingDetails>(initial.details);
  const [step, setStep] = useState<Step>("basics");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ message: string; conflict?: boolean } | null>(null);
  const [confirmLiveSave, setConfirmLiveSave] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  const changed = DETAIL_KEYS.filter((key) => !same(details[key], saved.details[key]));
  const dirty = changed.length > 0;
  useUnsavedChangesWarning(dirty && !saving);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const todo = submissionProblems(details, saved.photos.length);
  const todoBySection = (id: SectionId) =>
    Object.keys(todo).filter((key) => (FIELD_SECTION[key] ?? "basics") === id).length;
  const sectionsDone = SECTIONS.filter((s) => todoBySection(s.id) === 0).length;
  const index = STEPS.indexOf(step);
  const section = SECTIONS.find((s) => s.id === step);
  const Fields = step !== "review" && step !== "photos" ? SECTION_FIELDS[step] : null;

  function set(patch: Partial<ListingDetails>) {
    setDetails((previous) => ({ ...previous, ...patch }));
    setErrors((previous) => {
      const next = { ...previous };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
  }

  function setType(type: ListingType) {
    setDetails((previous) => withListingType(previous, type));
    setFormKey((k) => k + 1); // occupancy inputs reset with the type
  }

  function goTo(next: Step) {
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function showErrors(found: Record<string, string>, message = "Some details need attention.") {
    setErrors(found);
    setProblem({ message });
    const first = Object.keys(found)
      .map((key) => FIELD_SECTION[key.split(".")[0]] ?? "basics")
      .sort((a, b) => STEPS.indexOf(a) - STEPS.indexOf(b))[0];
    if (first && first !== step && step !== "review") goTo(first);
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  /** Brings the screen up to date with the server's copy (after a save, photo change or conflict). */
  function apply(listing: OwnerListing, keepEdits = false) {
    setSaved(listing);
    if (!keepEdits) {
      setDetails(listing.details);
      setErrors({});
      setFormKey((k) => k + 1);
    }
  }

  async function save(acknowledgeReview = false) {
    if (saving || !dirty) return;
    setProblem(null);
    const body = {
      version: saved.version,
      details: Object.fromEntries(changed.map((key) => [key, details[key]])),
      ...(acknowledgeReview && { acknowledgeReview: true as const }),
    };
    const parsed = updateListingSchema.safeParse(body);
    const found = {
      ...consistencyProblems(details),
      ...(parsed.success ? {} : listingFieldErrors(parsed.error)),
    };
    if (Object.keys(found).length > 0) return showErrors(found);
    if (live(saved) && !acknowledgeReview) {
      setConfirmLiveSave(true);
      return;
    }
    setConfirmLiveSave(false);
    setSaving(true);
    const result = await patchJson<{ listing: OwnerListing }>(`/api/listings/${saved.id}`, body);
    setSaving(false);
    if (result.ok) {
      const listing = result.data.listing;
      if (listing.status === "PENDING_REVIEW") {
        toast({
          title: "Changes saved and sent for review",
          description: "The listing is hidden until it's approved again.",
          tone: "success",
        });
        router.push(`/listings/${listing.id}`);
        router.refresh();
        return;
      }
      apply(listing);
      toast({
        title: saved.status === "REJECTED" ? "Saved — moved back to drafts" : "Draft saved",
        tone: "success",
      });
      router.refresh();
      return;
    }
    if (result.fieldErrors) return showErrors(result.fieldErrors, result.message);
    const current = currentListingOf(result);
    if (current) setSaved((previous) => ({ ...current, details: previous.details }));
    setProblem({
      message: result.message,
      conflict: result.code === "LISTING_VERSION_CONFLICT",
    });
    if (current && !current.editable) {
      router.push(`/listings/${current.id}`);
      return;
    }
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  async function loadLatest() {
    const latest = await getJson<{ view: "owner"; listing: OwnerListing }>(
      `/api/listings/${saved.id}`,
    );
    if (!latest.ok) {
      setProblem({ message: "We couldn't load the latest version. Please reload the page." });
      return;
    }
    apply(latest.data.listing);
    setProblem(null);
    toast({ title: "Loaded the latest version" });
  }

  const commands = useListingCommands({
    onChanged: (_target, listing) => {
      if (listing?.status === "PENDING_REVIEW") {
        router.push(`/listings/${listing.id}`);
        router.refresh();
      } else if (listing) {
        apply(listing, true);
      }
    },
  });

  const preview = buildPublicListing({
    id: saved.id,
    currency: saved.currency,
    details,
    photos: saved.photos.filter((p) => p.moderationStatus === "APPROVED"),
    provider: { displayName: saved.providerName, profileId: null },
    availabilityConfirmedOn: null,
  });
  const pendingPhotos = saved.photos.filter((p) => p.moderationStatus === "PENDING").length;
  const title = details.title?.trim() || "Untitled draft";

  return (
    <PageContainer>
      <PageHeader
        title={saved.status === "DRAFT" ? "Edit draft listing" : "Edit listing"}
        description={title}
        actions={<ListingStatusBadge status={saved.status} />}
      />

      {saved.status === "REJECTED" && (
        <FormAlert tone="error" className="mt-4">
          <strong className="font-semibold">This listing wasn&apos;t approved.</strong>{" "}
          {saved.rejectionReason ?? ""} Saving changes moves it back to drafts so you can submit it
          again.
        </FormAlert>
      )}
      {live(saved) && (
        <FormAlert tone="info" className="mt-4">
          This listing is {saved.status === "ACTIVE" ? "live" : "paused"}. Saving changes to its
          details sends it back for review, and it&apos;s hidden until it&apos;s approved again.
          Photo changes don&apos;t: new photos are reviewed on their own.
        </FormAlert>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Listing sections" className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          <div className="mb-3">
            <p className="text-label font-semibold text-ink">
              {sectionsDone} of {SECTIONS.length} sections ready
            </p>
            <Meter
              value={sectionsDone}
              max={SECTIONS.length}
              label="Sections ready to submit"
              valueText={`${sectionsDone} of ${SECTIONS.length} sections ready`}
            />
          </div>
          <ol className="relative flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {STEPS.map((id, i) => {
              const remaining = id === "review" ? 0 : todoBySection(id);
              const label =
                id === "review" ? "Review and submit" : SECTIONS.find((s) => s.id === id)!.title;
              return (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => goTo(id)}
                    aria-current={id === step ? "step" : undefined}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-label transition-colors",
                      id === step
                        ? "bg-primary-50 font-semibold text-primary-800"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink",
                    )}
                  >
                    <span className="whitespace-nowrap lg:whitespace-normal">
                      <span className="sr-only">Section {i + 1}: </span>
                      {label}
                    </span>
                    {id !== "review" &&
                      (remaining === 0 ? (
                        <Check aria-label="ready" className="size-4 text-success-700" />
                      ) : (
                        <span className="text-caption tabular-nums">
                          {remaining}
                          <span className="sr-only"> to do</span>
                        </span>
                      ))}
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
            {section?.title ?? "Review and submit"}
          </h2>
          <p className="mt-1 text-body-sm text-ink-muted">
            {section?.intro ??
              "Check what still needs doing, see the listing as members will, and submit it for review."}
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

          <div key={formKey} className="mt-6 flex flex-col gap-6">
            {Fields && (
              <Fields
                details={details}
                set={set}
                setType={setType}
                errors={errors}
                disabled={saving}
              />
            )}
            {step === "photos" && (
              <ListingPhotos
                listingId={saved.id}
                photos={saved.photos}
                onListing={(listing) => apply(listing, true)}
                disabled={saving}
              />
            )}
            {step === "review" && (
              <Review
                todo={todo}
                onEdit={goTo}
                dirty={dirty}
                status={saved.status}
                pendingPhotos={pendingPhotos}
                preview={preview}
                onSubmit={() => commands.request({ id: saved.id, title }, "submit")}
                submitting={commands.busy === saved.id}
                submitError={commands.error}
              />
            )}
          </div>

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
                  variant="secondary"
                  onClick={() => goTo(STEPS[index + 1])}
                  disabled={saving}
                  trailingIcon={<ArrowRight aria-hidden="true" className="size-4" />}
                >
                  {index === STEPS.length - 2 ? "Review" : "Next section"}
                </Button>
              )}
              <Button
                onClick={() => void save()}
                disabled={saving || !dirty}
                leadingIcon={saving ? <Spinner /> : <Check aria-hidden="true" className="size-4" />}
              >
                {saving
                  ? "Saving…"
                  : !dirty
                    ? "All changes saved"
                    : live(saved)
                      ? "Save changes"
                      : "Save draft"}
              </Button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <ButtonLink href="/listings" variant="ghost" size="sm">
              {dirty ? "Leave without saving" : "Back to my listings"}
            </ButtonLink>
            <ButtonLink
              href={`/listings/${saved.id}`}
              variant="ghost"
              size="sm"
              leadingIcon={<Eye aria-hidden="true" className="size-4" />}
            >
              Manage listing
            </ButtonLink>
          </div>
        </div>
      </div>

      <Modal
        open={confirmLiveSave}
        onClose={() => setConfirmLiveSave(false)}
        title="Send your changes for review?"
        description="Saving changes to a live listing sends it back for review."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmLiveSave(false)}>
              Keep editing
            </Button>
            <Button onClick={() => void save(true)} disabled={saving}>
              Save and send for review
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-ink-muted">
          Members won&apos;t see the listing until it&apos;s approved again. If you only need to
          hide it for a while, pause it instead.
        </p>
      </Modal>
      {commands.dialog}
    </PageContainer>
  );
}

function Review({
  todo,
  onEdit,
  dirty,
  status,
  pendingPhotos,
  preview,
  onSubmit,
  submitting,
  submitError,
}: {
  todo: Record<string, string>;
  onEdit: (step: Step) => void;
  dirty: boolean;
  status: OwnerListing["status"];
  pendingPhotos: number;
  preview: ReturnType<typeof buildPublicListing>;
  onSubmit: () => void;
  submitting: boolean;
  submitError: { message: string; problems?: string[] } | null;
}) {
  const items = Object.entries(todo).sort(
    ([a], [b]) =>
      STEPS.indexOf(FIELD_SECTION[a] ?? "basics") - STEPS.indexOf(FIELD_SECTION[b] ?? "basics"),
  );
  const ready = items.length === 0;
  const canSubmit = status === "DRAFT" || status === "REJECTED";

  return (
    <>
      <Card className="p-4 sm:p-5" data-testid="submission-checklist">
        <h3 className="text-subheading font-semibold text-ink">
          {ready ? "Ready to submit" : "Still to do before submitting"}
        </h3>
        {ready ? (
          <p className="mt-1 text-body-sm text-ink-muted">
            Everything needed for review is filled in.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {items.map(([key, message]) => (
              <li key={key} className="flex items-start justify-between gap-3 py-2">
                <span className="flex items-start gap-2 text-body-sm text-ink">
                  <CircleAlert
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-warning-700"
                  />
                  {message}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onEdit(FIELD_SECTION[key] ?? "basics")}
                  leadingIcon={<Pencil aria-hidden="true" className="size-3.5" />}
                >
                  Fix<span className="sr-only">: {message}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {canSubmit && (
        <div className="flex flex-col gap-2">
          {submitError && (
            <FormAlert tone="error">
              {submitError.message}
              {submitError.problems && (
                <ul className="mt-1 list-disc pl-5">
                  {submitError.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </FormAlert>
          )}
          {status === "REJECTED" && !dirty && (
            <p className="text-caption text-ink-muted">
              Change what the review asked for and save. The listing then moves back to drafts and
              can be submitted again.
            </p>
          )}
          {dirty && (
            <p className="text-caption text-ink-muted">Save your changes before submitting.</p>
          )}
          <div>
            <Button
              onClick={onSubmit}
              disabled={!ready || dirty || status !== "DRAFT" || submitting}
              leadingIcon={
                submitting ? <Spinner /> : <Send aria-hidden="true" className="size-4" />
              }
            >
              {submitting ? "Submitting…" : "Submit for review"}
            </Button>
          </div>
        </div>
      )}

      <section aria-labelledby="preview-heading" className="flex flex-col gap-3">
        <div>
          <h3 id="preview-heading" className="text-subheading font-semibold text-ink">
            Preview: what members will see
          </h3>
          <p className="text-caption text-ink-muted">
            Built by the same rule the app uses to show listings to others
            {dirty ? ", including your unsaved changes" : ""}. Only approved photos are shown
            {pendingPhotos > 0
              ? ` — ${pendingPhotos} ${pendingPhotos === 1 ? "photo is" : "photos are"} waiting for review`
              : ""}
            .
          </p>
        </div>
        {preview ? (
          <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
            <PublicListingView listing={preview} />
          </div>
        ) : (
          <p className="rounded-xl bg-surface-muted p-4 text-body-sm text-ink-muted">
            The preview appears once the title, description, location and rent are filled in.
          </p>
        )}
      </section>
    </>
  );
}
