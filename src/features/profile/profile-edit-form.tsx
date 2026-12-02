"use client";

import { Eye, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { getJson, patchJson } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { useSession } from "@/features/auth/session-provider";
import { Spinner } from "@/features/auth/spinner";
import { buildPublicProfile, photoNotice } from "@/lib/profile/public-view";
import type { InterestOption, OwnerPhoto, OwnerProfile } from "@/lib/profile/types";
import { InterestPicker } from "./components/interest-picker";
import { PhotoManager } from "./components/photo-manager";
import { AboutFields, BasicsFields, VisibilityFields } from "./components/profile-fields";
import { PublicProfilePreview } from "./components/public-profile-preview";
import {
  changedFields,
  draftCompletion,
  draftFromProfile,
  draftToViewSource,
  isDirty,
  validateDraft,
  type ProfileDraft,
} from "./draft";
import { useUnsavedChangesWarning } from "./use-unsaved-changes";

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card className="p-5 sm:p-6" role="region" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-heading font-semibold text-ink">
        {title}
      </h2>
      {description && <p className="mt-0.5 text-body-sm text-ink-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </Card>
  );
}

/**
 * Edit everything on one page, prefilled from the saved profile. Only changed fields are
 * sent (PATCH), with the version last read: if the profile changed in another tab, the
 * server answers 409 and the person chooses to load the latest version.
 */
export function ProfileEditForm({
  initialProfile,
  catalog,
}: {
  initialProfile: OwnerProfile;
  catalog: InterestOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const { setProfile } = useSession();
  const [saved, setSaved] = useState(initialProfile);
  const [savedDraft, setSavedDraft] = useState(() => draftFromProfile(initialProfile));
  const [draft, setDraft] = useState<ProfileDraft>(savedDraft);
  const [photo, setPhoto] = useState<OwnerPhoto | null>(initialProfile.photo);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ message: string; conflict?: boolean } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);

  const dirty = isDirty(draft, savedDraft);
  useUnsavedChangesWarning(dirty);

  function update<K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    if (errors[key]) setErrors((previous) => ({ ...previous, [key]: undefined }));
  }

  function applySaved(profile: OwnerProfile) {
    const fresh = draftFromProfile(profile);
    setSaved(profile);
    setSavedDraft(fresh);
    setDraft(fresh);
    setPhoto(profile.photo);
    setProfile(profile);
  }

  async function save() {
    if (saving) return;
    setProblem(null);
    const found = validateDraft(draft, catalog);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setProblem({ message: "Please fix the highlighted fields." });
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    const changes = changedFields(draft, savedDraft, catalog);
    if (Object.keys(changes).length === 0) return;

    setSaving(true);
    const result = await patchJson<{ profile: OwnerProfile }>("/api/profile/me", {
      version: saved.version,
      ...changes,
    });
    setSaving(false);

    if (result.ok) {
      applySaved(result.data.profile);
      toast({ title: "Profile saved", tone: "success" });
      router.refresh();
      return;
    }
    if (result.fieldErrors) setErrors(result.fieldErrors);
    setProblem({ message: result.message, conflict: result.code === "PROFILE_VERSION_CONFLICT" });
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  async function loadLatest() {
    const latest = await getJson<{ profile: OwnerProfile }>("/api/profile/me");
    if (!latest.ok) {
      setProblem({ message: "We couldn't load the latest version. Please reload the page." });
      return;
    }
    applySaved(latest.data.profile);
    setErrors({});
    setProblem(null);
    toast({ title: "Loaded the latest version of your profile" });
  }

  function onPhotoChange(next: OwnerPhoto | null) {
    setPhoto(next);
    const updated: OwnerProfile = {
      ...saved,
      photo: next,
      completion: draftCompletion(savedDraft, next, saved.hasLifestyle, saved.hasHousing),
    };
    setSaved(updated);
    setProfile(updated);
    router.refresh();
  }

  const preview = buildPublicProfile(
    draftToViewSource(
      draft,
      catalog,
      photo ? { ...photo } : null,
      saved.id,
      saved.sharedLifestyleTags,
      saved.sharedHousing,
    ),
  );

  return (
    <PageContainer width="narrow">
      <PageHeader
        title="Edit profile"
        description="Changes to your photo save straight away. Everything else saves when you choose Save changes."
      />

      <form
        noValidate
        className="mt-6 flex flex-col gap-6"
        aria-busy={saving}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Section id="photo" title="Photo">
          <PhotoManager photo={photo} onChange={onPhotoChange} />
        </Section>
        <Section id="basics" title="The basics">
          <BasicsFields draft={draft} update={update} errors={errors} disabled={saving} />
        </Section>
        <Section id="about" title="About you">
          <AboutFields draft={draft} update={update} errors={errors} disabled={saving} />
        </Section>
        <Section
          id="interests"
          title="Interests"
          description="Choose what you enjoy. You can remove any of them."
        >
          <InterestPicker
            catalog={catalog}
            selected={draft.interests}
            onChange={(slugs) => update("interests", slugs)}
            error={errors.interests}
            disabled={saving}
          />
        </Section>
        <Section id="privacy" title="Privacy">
          <VisibilityFields
            value={draft.visibility}
            onChange={(value) => update("visibility", value)}
            disabled={saving}
          />
        </Section>

        {problem && (
          <FormAlert ref={alertRef} tone="error">
            {problem.message}
            {problem.conflict && (
              <div className="mt-2">
                <Button size="sm" variant="secondary" onClick={() => void loadLatest()}>
                  Load latest version (discards your unsaved edits)
                </Button>
              </div>
            )}
          </FormAlert>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <ButtonLink href="/profile" variant="ghost">
            {dirty ? "Cancel" : "Back to my profile"}
          </ButtonLink>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="secondary"
              onClick={() => setPreviewOpen(true)}
              leadingIcon={<Eye aria-hidden="true" className="size-4" />}
            >
              Preview
            </Button>
            <Button
              type="submit"
              disabled={!dirty || saving}
              leadingIcon={saving ? <Spinner /> : <Save aria-hidden="true" className="size-4" />}
            >
              {saving ? "Saving…" : dirty ? "Save changes" : "No changes to save"}
            </Button>
          </div>
        </div>
      </form>

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="How others will see you"
        description={dirty ? "Includes your unsaved changes." : undefined}
        size="lg"
        footer={<Button onClick={() => setPreviewOpen(false)}>Close preview</Button>}
      >
        <PublicProfilePreview
          profile={preview}
          visibility={draft.visibility}
          photoNotice={photoNotice(photo)}
        />
      </Modal>
    </PageContainer>
  );
}
