"use client";

import { Eye, Home, Pencil, Sparkles, UserRoundPlus } from "lucide-react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { TagList } from "@/components/product/details";
import { ProfileCompletion } from "@/components/product/profile-completion";
import { ProfilePortrait } from "@/components/product/profile-portrait";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { useSession } from "@/features/auth/session-provider";
import { occupationCategoryText, visibilityText } from "@/lib/profile/catalog";
import type { OwnerLifestyle } from "@/lib/lifestyle/types";
import type { OwnerProfile, ProfilePreview } from "@/lib/profile/types";
import { PublicProfilePreview } from "./components/public-profile-preview";
import { LifestyleCard } from "./components/lifestyle-card";

const photoStatusText = {
  PENDING: { tone: "warning", text: "Photo waiting for review" },
  APPROVED: { tone: "success", text: "Photo visible to others" },
  REJECTED: { tone: "danger", text: "Photo not approved" },
} as const;

/** My profile: the owner's private view and "How others see you". */
export function MyProfile({
  profile,
  preview,
  lifestyle = null,
}: {
  profile: OwnerProfile | null;
  preview: ProfilePreview | null;
  lifestyle?: OwnerLifestyle | null;
}) {
  const { user } = useSession();

  if (!profile || !preview) {
    return (
      <PageContainer>
        <PageHeader
          title="My profile"
          description="How you introduce yourself to potential roommates."
        />
        <EmptyState
          className="mt-8"
          icon={<UserRoundPlus />}
          title="You haven't created your profile yet"
          description="It takes a few minutes. Only your name and what you do are required, and you choose who can see it."
          action={<ButtonLink href="/profile/setup">Create your profile</ButtonLink>}
        />
      </PageContainer>
    );
  }

  const todo = profile.completion.items.filter((item) => !item.done);

  const overview = (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <Card className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <ProfilePortrait
              src={
                profile.photo && profile.photo.moderationStatus !== "REJECTED"
                  ? profile.photo.url
                  : null
              }
              sizes="96px"
              className="size-24 shrink-0 rounded-full"
            />
            <div className="min-w-0">
              <h2 className="font-display text-title font-semibold break-words text-ink">
                {profile.displayName}
              </h2>
              <p className="text-body-sm text-ink-muted">
                {[profile.occupationTitle, occupationCategoryText[profile.occupationCategory]]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {profile.photo && (
                <Badge tone={photoStatusText[profile.photo.moderationStatus].tone} className="mt-2">
                  {photoStatusText[profile.photo.moderationStatus].text}
                </Badge>
              )}
            </div>
          </div>
          {profile.bio ? (
            <p className="mt-5 text-body whitespace-pre-line text-ink">{profile.bio}</p>
          ) : (
            <p className="mt-5 text-body-sm text-ink-muted">
              No bio yet.{" "}
              <a
                href="/profile/edit#about-title"
                className="font-semibold text-primary-700 underline"
              >
                Add a few lines
              </a>
            </p>
          )}
        </Card>

        {profile.prompts.length > 0 && (
          <Card className="p-5 sm:p-6">
            <h2 className="text-heading font-semibold text-ink">About me</h2>
            <dl className="mt-3 flex flex-col gap-4">
              {profile.prompts.map((prompt) => (
                <div key={prompt.key}>
                  <dt className="text-label font-semibold text-ink">{prompt.question}</dt>
                  <dd className="mt-1 text-body-sm whitespace-pre-line text-ink-muted">
                    {prompt.answer}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        )}

        <Card className="p-5 sm:p-6">
          <h2 className="text-heading font-semibold text-ink">Interests</h2>
          <div className="mt-3">
            {profile.interests.length > 0 ? (
              <TagList
                label="Interests"
                kind="interest"
                items={profile.interests.map((interest) => interest.label)}
              />
            ) : (
              <p className="text-body-sm text-ink-muted">No interests chosen yet.</p>
            )}
          </div>
        </Card>

        <LifestyleCard lifestyle={lifestyle} visibility={profile.visibility} />

        <Card tone="sage" className="p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-heading font-semibold text-ink">
            <Sparkles aria-hidden="true" className="size-5" />
            Coming next
          </h2>
          <p className="mt-1 text-body-sm text-ink-muted">
            Housing preferences (areas, budget, move-in date) are being added in the next step.
          </p>
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-5">
          <h2 className="mb-4 text-subheading font-semibold text-ink">Profile completion</h2>
          <ProfileCompletion steps={profile.completion.items} singleColumn />
          <p className="mt-4 text-caption text-ink-muted">
            {todo.length === 0
              ? "Nice — your profile has everything we suggest."
              : "Suggestions only. Nothing here is required, and it isn't a rating or trust score."}
          </p>
        </Card>

        <Card className="p-5">
          <h2 className="text-subheading font-semibold text-ink">Who can see your profile</h2>
          <p className="mt-2 flex items-center gap-2 text-body-sm font-semibold text-ink">
            <Eye aria-hidden="true" className="size-4" />
            {visibilityText[profile.visibility].label}
          </p>
          <p className="mt-1 text-body-sm text-ink-muted">
            {visibilityText[profile.visibility].detail}
          </p>
          <ButtonLink href="/profile/edit#privacy-title" variant="soft" size="sm" className="mt-4">
            Change visibility
          </ButtonLink>
        </Card>

        <Card className="p-5">
          <h2 className="text-subheading font-semibold text-ink">Account</h2>
          <ul className="mt-3 divide-y divide-line">
            <li className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-body-sm text-ink">Email</span>
              <Badge tone={user.emailVerified ? "success" : "neutral"}>
                {user.emailVerified ? "Verified" : "Not verified yet"}
              </Badge>
            </li>
            <li className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-body-sm text-ink">Identity</span>
              <Badge tone="neutral">Not started</Badge>
            </li>
          </ul>
          <p className="mt-3 text-caption text-ink-muted">
            Your email and account details are private and never appear on your profile.
          </p>
        </Card>
      </div>
    </div>
  );

  return (
    <PageContainer>
      <PageHeader
        title="My profile"
        description="How you introduce yourself to potential roommates."
        actions={
          <ButtonLink
            href="/profile/edit"
            variant="secondary"
            leadingIcon={<Pencil aria-hidden="true" className="size-4" />}
          >
            Edit profile
          </ButtonLink>
        }
      />
      <Tabs
        className="mt-6"
        label="Profile views"
        tabs={[
          { id: "overview", label: "Your profile", content: overview },
          {
            id: "public",
            label: "How others see you",
            content: (
              <PublicProfilePreview
                profile={preview.asSeenByMembers}
                visibility={preview.visibility}
                photoNotice={preview.photoNotice}
              />
            ),
          },
        ]}
      />
      <p className="mt-8 flex items-center gap-2 text-caption text-ink-muted">
        <Home aria-hidden="true" className="size-4" />
        Discovery, matches and messages elsewhere in the app still use sample people for now.
      </p>
    </PageContainer>
  );
}
