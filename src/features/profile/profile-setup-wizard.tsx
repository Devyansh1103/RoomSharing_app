"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ProfileCompletion } from "@/components/product/profile-completion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { postJson, putFile } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { useSession } from "@/features/auth/session-provider";
import { Spinner } from "@/features/auth/spinner";
import { buildPublicProfile } from "@/lib/profile/public-view";
import type { InterestOption, OwnerPhoto, OwnerProfile } from "@/lib/profile/types";
import { cn } from "@/lib/cn";
import { InterestPicker } from "./components/interest-picker";
import { PhotoPicker, useObjectUrl } from "./components/photo-picker";
import { AboutFields, BasicsFields, VisibilityFields } from "./components/profile-fields";
import { PublicProfilePreview } from "./components/public-profile-preview";
import {
  draftCompletion,
  draftToBody,
  draftToViewSource,
  emptyDraft,
  validateDraft,
  type ProfileDraft,
} from "./draft";
import { useUnsavedChangesWarning } from "./use-unsaved-changes";

const STEPS = [
  { id: "basics", title: "The basics", hint: "Your name and what you do." },
  { id: "about", title: "About you", hint: "A short bio and optional questions." },
  { id: "interests", title: "Interests", hint: "Things you enjoy — great conversation starters." },
  { id: "photo", title: "Photo", hint: "Optional, but it helps people recognise you." },
  { id: "privacy", title: "Privacy", hint: "Choose who can see your profile." },
  { id: "preview", title: "Preview", hint: "Check how others will see you, then save." },
] as const;

/** Fields validated before leaving each step (the rest are optional). */
const STEP_FIELDS: Record<(typeof STEPS)[number]["id"], string[]> = {
  basics: ["displayName", "occupationCategory", "occupationTitle"],
  about: ["bio", "prompts"],
  interests: ["interests"],
  photo: [],
  privacy: ["visibility"],
  preview: [],
};

/**
 * Profile creation: six short steps. Everything entered is kept in one draft object while
 * moving back and forth, and leaving the page with unsaved input asks for confirmation.
 * Nothing is sent until "Save profile"; the photo uploads right after the profile is created.
 */
export function ProfileSetupWizard({ catalog }: { catalog: InterestOption[] }) {
  const router = useRouter();
  const toast = useToast();
  const { user, setProfile } = useSession();
  const [draft, setDraft] = useState<ProfileDraft>(() =>
    emptyDraft(user.fullName.split(" ")[0] ?? ""),
  );
  const [initial] = useState(draft);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState<"idle" | "profile" | "photo" | "done">("idle");
  const [formError, setFormError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const localPhotoUrl = useObjectUrl(photoFile);

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || Boolean(photoFile);
  useUnsavedChangesWarning(dirty && saving !== "done");

  const current = STEPS[step];
  const busy = saving === "profile" || saving === "photo";

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  function update<K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    if (errors[key]) setErrors((previous) => ({ ...previous, [key]: undefined }));
  }

  function stepErrors(index: number) {
    const all = validateDraft(draft, catalog);
    return Object.fromEntries(
      Object.entries(all).filter(([field]) => STEP_FIELDS[STEPS[index].id].includes(field)),
    );
  }

  function next() {
    const problems = stepErrors(step);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setStep((value) => Math.min(value + 1, STEPS.length - 1));
  }

  function goTo(index: number) {
    if (index < step) setStep(index);
  }

  async function save() {
    const problems = validateDraft(draft, catalog);
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      const firstBad = STEPS.findIndex((s) => STEP_FIELDS[s.id].some((f) => problems[f]));
      setStep(Math.max(firstBad, 0));
      return;
    }
    setFormError(null);
    setSaving("profile");
    const created = await postJson<{ profile: OwnerProfile }>(
      "/api/profile",
      draftToBody(draft, catalog),
    );
    if (!created.ok) {
      setSaving("idle");
      if (created.code === "PROFILE_EXISTS") {
        router.replace("/profile/edit");
        return;
      }
      if (created.fieldErrors) setErrors(created.fieldErrors);
      setFormError(created.message);
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }

    let profile = created.data.profile;
    let photoProblem: string | null = null;
    if (photoFile) {
      setSaving("photo");
      const uploaded = await putFile<{ photo: OwnerPhoto }>("/api/profile/me/photo", photoFile);
      if (uploaded.ok) {
        profile = {
          ...profile,
          photo: uploaded.data.photo,
          completion: draftCompletion(draft, uploaded.data.photo),
        };
      } else {
        photoProblem = uploaded.message;
      }
    }

    setSaving("done");
    setProfile(profile);
    toast({
      title: "Profile created",
      description: photoProblem
        ? `Your profile is saved, but the photo didn't upload: ${photoProblem} You can add it from Edit profile.`
        : "You can change anything from My profile at any time.",
      tone: photoProblem ? "neutral" : "success",
    });
    router.replace("/profile");
    router.refresh();
  }

  const previewPhoto =
    photoFile && localPhotoUrl
      ? { url: localPhotoUrl, width: 1, height: 1, moderationStatus: "PENDING" as const }
      : null;

  return (
    <PageContainer width="narrow">
      <PageHeader
        title="Create your profile"
        description="Six short steps. Only your name and what you do are required — everything else is up to you."
      />

      <nav aria-label="Profile setup progress" className="mt-6">
        <p className="mb-2 text-label font-semibold text-ink">
          Step {step + 1} of {STEPS.length}: {current.title}
        </p>
        <ol className="grid grid-cols-6 gap-1.5">
          {STEPS.map((s, index) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => goTo(index)}
                disabled={index >= step || busy}
                aria-current={index === step ? "step" : undefined}
                aria-label={`${s.title}${index < step ? " (done — go back)" : index === step ? " (current)" : ""}`}
                className={cn(
                  "block h-2 w-full rounded-full transition-colors",
                  index < step && "bg-primary-600 hover:bg-primary-700",
                  index === step && "bg-primary-400",
                  index > step && "bg-surface-sunken",
                )}
              />
            </li>
          ))}
        </ol>
      </nav>

      <Card className="mt-6 p-5 sm:p-6">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-heading font-semibold text-ink outline-none"
        >
          {current.title}
        </h2>
        <p className="mt-0.5 mb-5 text-body-sm text-ink-muted">{current.hint}</p>

        {formError && (
          <FormAlert ref={alertRef} tone="error" className="mb-5">
            {formError}
          </FormAlert>
        )}

        {current.id === "basics" && (
          <BasicsFields draft={draft} update={update} errors={errors} disabled={busy} />
        )}
        {current.id === "about" && (
          <AboutFields draft={draft} update={update} errors={errors} disabled={busy} />
        )}
        {current.id === "interests" && (
          <InterestPicker
            catalog={catalog}
            selected={draft.interests}
            onChange={(slugs) => update("interests", slugs)}
            error={errors.interests}
            disabled={busy}
          />
        )}
        {current.id === "photo" && (
          <PhotoPicker
            previewUrl={localPhotoUrl}
            onSelect={setPhotoFile}
            onRemove={() => setPhotoFile(null)}
            disabled={busy}
            status={
              <p className="text-caption text-ink-muted">
                New photos are reviewed before other members can see them. Until then, they see an
                illustration.
              </p>
            }
          />
        )}
        {current.id === "privacy" && (
          <VisibilityFields
            value={draft.visibility}
            onChange={(value) => update("visibility", value)}
            disabled={busy}
          />
        )}
        {current.id === "preview" && (
          <div className="flex flex-col gap-6">
            <PublicProfilePreview
              profile={buildPublicProfile(draftToViewSource(draft, catalog, previewPhoto))}
              visibility={draft.visibility}
              photoNotice={photoFile ? "pending-review" : "none"}
            />
            <ProfileCompletion steps={draftCompletion(draft, previewPhoto).items} singleColumn />
          </div>
        )}

        <div className="mt-8 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:justify-between">
          <Button
            variant="ghost"
            onClick={() => setStep((value) => Math.max(value - 1, 0))}
            disabled={step === 0 || busy}
            leadingIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
          >
            Back
          </Button>
          {current.id !== "preview" ? (
            <Button
              onClick={next}
              disabled={busy}
              trailingIcon={<ArrowRight aria-hidden="true" className="size-4" />}
            >
              {current.id === "photo" && !photoFile ? "Skip for now" : "Continue"}
            </Button>
          ) : (
            <Button
              onClick={() => void save()}
              disabled={busy || saving === "done"}
              leadingIcon={busy ? <Spinner /> : <Check aria-hidden="true" className="size-4" />}
            >
              {saving === "profile"
                ? "Saving your profile…"
                : saving === "photo"
                  ? "Uploading your photo…"
                  : "Save profile"}
            </Button>
          )}
        </div>
      </Card>
    </PageContainer>
  );
}
