import { EyeOff, Info } from "lucide-react";
import { RoommateProfileCard, type RoommateCardData } from "@/components/product/roommate-card";
import { Card } from "@/components/ui/card";
import { visibilityText, type ProfileVisibilityValue } from "@/lib/profile/catalog";
import type { PublicProfile, ProfilePreview } from "@/lib/profile/types";

/** Adapts a PublicProfile to the shared discovery card (same rendering as discovery). */
export function toCardData(profile: PublicProfile): RoommateCardData {
  return {
    id: profile.id,
    displayName: profile.displayName,
    occupation: {
      category: occupationToCard[profile.occupationCategory],
      title: profile.occupationTitle ?? "",
    },
    bio: profile.bio ?? "",
    interests: profile.interests.map((interest) => interest.label),
    // A stable illustration colour per person (when there is no visible photo).
    portraitTone: parseInt(profile.id.slice(0, 2), 16) || 0,
    photoUrl: profile.photo?.url ?? null,
    lifestyleTags: profile.lifestyleTags,
    // Phase 12: completed checks only (each named, with its date where it has one).
    ...(profile.verification.length > 0 && { verification: profile.verification }),
    ...housingCardData(profile),
  };
}

/** Shared housing → the card's existing location / budget / move-in rows (Phase 1 types). */
function housingCardData(profile: PublicProfile): Partial<RoommateCardData> {
  const card = profile.housing?.card;
  if (!card) return {};
  return {
    ...(card.localities.length > 0 && { preferredLocalities: card.localities }),
    ...(card.budget && {
      budget: {
        min: { amountMinor: card.budget.minMinor ?? 0, currency: "INR" as const },
        max: { amountMinor: card.budget.maxMinor, currency: "INR" as const },
        basis: card.budget.basis === "PER_PERSON" ? ("per_person" as const) : ("total" as const),
      },
    }),
    ...(card.moveInFrom && { moveInFrom: card.moveInFrom }),
  };
}

const occupationToCard = {
  STUDENT: "student",
  WORKING_PROFESSIONAL: "working_professional",
  RELOCATING: "relocating",
  OTHER: "other",
} as const;

const photoNoticeText: Record<ProfilePreview["photoNotice"], string | null> = {
  none: null,
  visible: null,
  "pending-review":
    "Your photo is waiting for review. Until it's approved, others see the illustration instead — you still see your photo.",
  rejected: "Your photo wasn't approved, so others can't see it. Please choose a different one.",
};

/**
 * "How others see you": the discovery card plus the about-me answers, rendered from
 * exactly the data another member would receive.
 */
export function PublicProfilePreview({
  profile,
  visibility,
  photoNotice = "none",
}: {
  profile: PublicProfile | null;
  visibility: ProfileVisibilityValue;
  photoNotice?: ProfilePreview["photoNotice"];
}) {
  if (!profile) {
    return (
      <Card tone="sage" className="flex items-start gap-3 p-5">
        <EyeOff aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-sage-700" />
        <div>
          <h3 className="text-subheading font-semibold text-ink">Your profile is hidden</h3>
          <p className="mt-1 text-body-sm text-ink-muted">{visibilityText.HIDDEN.detail}</p>
        </div>
      </Card>
    );
  }
  const notice = photoNoticeText[photoNotice];
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] md:items-start">
      <RoommateProfileCard
        profile={toCardData(profile)}
        variant="feature"
        hideCompatibility
        headingLevel="h3"
      />
      <div className="flex flex-col gap-4">
        <PublicProfileDetails profile={profile} />
        <Card tone="sage" className="p-5">
          <h3 className="flex items-center gap-2 text-subheading font-semibold text-ink">
            <Info aria-hidden="true" className="size-4.5" />
            {visibilityText[visibility].label} profile
          </h3>
          <p className="mt-1 text-body-sm text-ink-muted">{visibilityText[visibility].detail}</p>
          {notice && <p className="mt-2 text-body-sm text-ink-muted">{notice}</p>}
          <p className="mt-2 text-body-sm text-ink-muted">
            Never shown: your email, phone number, exact address or account details.
          </p>
        </Card>
      </div>
    </div>
  );
}

/**
 * The about-me answers and shared housing details of a public profile. Shared by the owner's
 * preview and the discovery profile view, so both render exactly the same public data.
 */
export function PublicProfileDetails({
  profile,
  headingLevel: Heading = "h3",
}: {
  profile: PublicProfile;
  headingLevel?: "h2" | "h3";
}) {
  return (
    <>
      {profile.prompts.length > 0 && (
        <Card className="p-5">
          <Heading className="text-subheading font-semibold text-ink">About me</Heading>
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
      {profile.housing && (
        <Card className="p-5">
          <Heading className="text-subheading font-semibold text-ink">
            {profile.housing.context === "HAVE_PLACE" ? "Their place" : "Looking for"}
          </Heading>
          <dl className="mt-3 flex flex-col gap-3">
            {profile.housing.items
              .filter((item) => item.key !== "context")
              .map((item) => (
                <div key={item.key}>
                  <dt className="text-label font-semibold text-ink">{item.question}</dt>
                  <dd className="mt-0.5 text-body-sm text-ink-muted">{item.answer}</dd>
                </div>
              ))}
          </dl>
        </Card>
      )}
    </>
  );
}
