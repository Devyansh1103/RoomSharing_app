"use client";

import { Eye, Lock, Pencil, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import { DemoNotice, LaterPhaseButton } from "@/components/feedback/preview-notices";
import { PageContainer, PageHeader } from "@/components/layout/page";
import {
  BudgetDisplay,
  LocationDisplay,
  MoveInDisplay,
  TagList,
  lifestyleEntries,
} from "@/components/product/details";
import { PortraitPlaceholder } from "@/components/product/placeholders";
import { ProfileCompletion } from "@/components/product/profile-completion";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { demoCurrentUser } from "@/data/demo";
import {
  occupationCategoryLabel,
  roomTypeLabel,
  userModeLabel,
  verificationMeta,
  visibilityLabel,
} from "@/lib/labels";
import type {
  Lifestyle,
  LifestyleKey,
  RoommateProfile,
  VerificationStatus,
  Visibility,
} from "@/types/domain";

const visibilityIcon: Record<Visibility, ReactNode> = {
  discovery: <Eye />,
  matches: <UsersRound />,
  private: <Lock />,
};

const verificationStatusLabel: Record<VerificationStatus, string> = {
  not_started: "Not started",
  pending: "In progress",
  verified: "Verified",
  expired: "Expired",
};

/** Only answers marked "discovery" are shown on the public card (KB §6, PRD §8.2). */
function publicLifestyle(): Lifestyle {
  const user = demoCurrentUser;
  const entries = (Object.keys(user.lifestyle) as LifestyleKey[]).filter(
    (key) => (user.lifestyleVisibility[key] ?? "private") === "discovery",
  );
  return Object.fromEntries(entries.map((key) => [key, user.lifestyle[key]])) as Lifestyle;
}

function publicCardProfile(): RoommateProfile {
  const user = demoCurrentUser;
  return {
    id: "me",
    displayName: user.displayName,
    age: user.age,
    occupation: user.occupation,
    bio: user.bio,
    modes: user.modes,
    preferredLocalities: user.preferredLocalities,
    budget: user.budget,
    moveInFrom: user.moveInFrom,
    stayDuration: user.stayDuration,
    lifestyle: publicLifestyle(),
    interests: user.interests,
    verification: user.verification,
    compatibility: { score: 0, highlights: [], differences: [], isSample: true },
    portraitTone: user.portraitTone,
  };
}

export function MyProfile() {
  const user = demoCurrentUser;

  const overview = (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <Card className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <PortraitPlaceholder
              tone={user.portraitTone}
              className="size-24 shrink-0 rounded-full"
            />
            <div className="min-w-0">
              <h2 className="font-display text-title font-semibold text-ink">
                {user.displayName}
                {user.age !== undefined && (
                  <span className="font-sans text-heading font-normal text-ink-muted">
                    , {user.age}
                  </span>
                )}
              </h2>
              <p className="text-body-sm text-ink-muted">
                {user.occupation.title} · {occupationCategoryLabel[user.occupation.category]}
              </p>
              <ul aria-label="What you're looking for" className="mt-2 flex flex-wrap gap-1.5">
                {user.modes.map((mode) => (
                  <li key={mode}>
                    <Badge tone="coral">{userModeLabel[mode]}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="mt-5 text-body text-ink">{user.bio}</p>
          <p className="mt-3 text-caption text-ink-muted">
            Profile photos arrive with moderated media upload in a later phase.
          </p>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-heading font-semibold text-ink">Interests</h2>
          <div className="mt-3">
            <TagList label="Interests" kind="interest" items={user.interests} />
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-heading font-semibold text-ink">Lifestyle</h2>
          <p className="mt-0.5 text-body-sm text-ink-muted">
            Each answer has its own visibility. Only &ldquo;Shown in discovery&rdquo; answers appear
            on your public card.
          </p>
          <dl className="mt-4 divide-y divide-line">
            {lifestyleEntries(user.lifestyle).map((entry) => {
              const visibility = user.lifestyleVisibility[entry.key] ?? "private";
              return (
                <div
                  key={entry.key}
                  className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                >
                  <dt className="text-body-sm text-ink-muted">{entry.label}</dt>
                  <dd className="text-body-sm font-medium text-ink">{entry.value}</dd>
                  <dd>
                    <Badge
                      tone={
                        visibility === "discovery"
                          ? "primary"
                          : visibility === "matches"
                            ? "sage"
                            : "neutral"
                      }
                      icon={visibilityIcon[visibility]}
                    >
                      {visibilityLabel[visibility]}
                    </Badge>
                  </dd>
                </div>
              );
            })}
          </dl>
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-5">
          <h2 className="mb-4 text-subheading font-semibold text-ink">Profile completion</h2>
          <ProfileCompletion steps={user.completion} singleColumn />
        </Card>

        <Card className="p-5">
          <h2 className="text-subheading font-semibold text-ink">Housing preferences</h2>
          <div className="mt-3 flex flex-col gap-2">
            <LocationDisplay localities={user.preferredLocalities} />
            <BudgetDisplay budget={user.budget} />
            <MoveInDisplay date={user.moveInFrom} />
            <p className="text-body-sm text-ink-muted">Planned stay: {user.stayDuration}</p>
            <p className="text-body-sm text-ink-muted">
              Room types: {user.roomTypes.map((type) => roomTypeLabel[type]).join(", ")}
            </p>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-subheading font-semibold text-ink">Verification</h2>
          <ul className="mt-3 divide-y divide-line">
            {user.verification.map((check) => (
              <li key={check.type} className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-body-sm text-ink">{verificationMeta[check.type].name}</span>
                <Badge tone={check.status === "verified" ? "success" : "neutral"}>
                  {verificationStatusLabel[check.status]}
                </Badge>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-caption text-ink-muted">
            Verification arrives with accounts. Other people only ever see which checks are complete
            — never your documents, email or phone number.
          </p>
        </Card>
      </div>
    </div>
  );

  const publicPreview = (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] md:items-start">
      <RoommateProfileCard
        profile={publicCardProfile()}
        variant="feature"
        hideCompatibility
        headingLevel="h2"
      />
      <Card tone="sage" className="p-5">
        <h2 className="text-subheading font-semibold text-ink">What others can see</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-body-sm text-ink-muted">
          <li>Your name, age, occupation, bio, interests and preferred areas.</li>
          <li>Lifestyle answers you&apos;ve marked &ldquo;Shown in discovery&rdquo;.</li>
          <li>Each viewer sees their own fit estimate with you.</li>
          <li>Never shown: your email, phone number, exact address or ID documents.</li>
        </ul>
      </Card>
    </div>
  );

  return (
    <PageContainer>
      <PageHeader
        title="My profile"
        description="How you describe yourself and what you're looking for."
        actions={
          <LaterPhaseButton
            feature="Editing your profile"
            variant="secondary"
            leadingIcon={<Pencil aria-hidden="true" className="size-4" />}
          >
            Edit profile
          </LaterPhaseButton>
        }
      />
      <DemoNotice className="mt-4">This profile belongs to a fictional sample user.</DemoNotice>
      <Tabs
        className="mt-6"
        label="Profile views"
        tabs={[
          { id: "overview", label: "Your profile", content: overview },
          { id: "public", label: "How others see you", content: publicPreview },
        ]}
      />
    </PageContainer>
  );
}
