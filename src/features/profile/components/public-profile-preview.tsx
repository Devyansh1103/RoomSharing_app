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
    portraitTone: 0,
    photoUrl: profile.photo?.url ?? null,
    lifestyleTags: profile.lifestyleTags,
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
        {profile.prompts.length > 0 && (
          <Card className="p-5">
            <h3 className="text-subheading font-semibold text-ink">About me</h3>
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
