import { Heart, UserRound, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { occupationCategoryLabel, userModeLabel } from "@/lib/labels";
import type { RoommateProfile } from "@/types/domain";
import { CompatibilityRing } from "./compatibility";
import {
  BudgetDisplay,
  LocationDisplay,
  MoveInDisplay,
  TagList,
  VerificationBadges,
  lifestyleTags,
} from "./details";
import { ProfilePortrait } from "./profile-portrait";

export type RoommateDecisionState = "interested" | "passed" | undefined;

/**
 * What the card can show. Housing, lifestyle, verification and fit sections are optional:
 * real profiles (Phase 3) don't have them yet, and the card simply leaves them out.
 * Sample `RoommateProfile` data still satisfies this type unchanged.
 */
export type RoommateCardData = Pick<
  RoommateProfile,
  "id" | "displayName" | "occupation" | "bio" | "interests" | "portraitTone"
> &
  Partial<
    Pick<
      RoommateProfile,
      | "age"
      | "modes"
      | "preferredLocalities"
      | "budget"
      | "moveInFrom"
      | "lifestyle"
      | "verification"
      | "compatibility"
    >
  > & {
    /** Visible photo URL, if the viewer may see one. */
    photoUrl?: string | null;
    /** Ready-made lifestyle tags (Phase 4 real profiles); used instead of `lifestyle`. */
    lifestyleTags?: string[];
  };

export interface RoommateProfileCardProps {
  profile: RoommateCardData;
  /** "feature": the one-at-a-time discovery card. "compact": grid and previews. */
  variant?: "feature" | "compact";
  decision?: RoommateDecisionState;
  onInterested?: () => void;
  onPass?: () => void;
  onViewProfile?: () => void;
  headingLevel?: "h2" | "h3";
  /** Hide the fit estimate, e.g. when previewing your own public card. */
  hideCompatibility?: boolean;
  /** Disables Interested / Not for me, e.g. while a decision is being saved. */
  actionsDisabled?: boolean;
  className?: string;
}

/**
 * Person card for roommate discovery. Visually distinct from listing cards: portrait-led,
 * coral accents, a "Person" type label, and Interested / Not for me actions (KB §17).
 * Shows discovery-level data only — nothing private or match-only (KB §6).
 */
export function RoommateProfileCard({
  profile,
  variant = "compact",
  decision,
  onInterested,
  onPass,
  onViewProfile,
  headingLevel: Heading = "h3",
  hideCompatibility,
  actionsDisabled,
  className,
}: RoommateProfileCardProps) {
  const feature = variant === "feature";
  const headingId = `person-${profile.id}-name`;
  const hasActions = Boolean(onInterested || onPass || onViewProfile);

  return (
    <article
      aria-labelledby={headingId}
      data-profile-id={profile.id}
      className={cn(
        "@container flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm",
        decision === "passed" && "opacity-70",
        className,
      )}
    >
      <div className="relative">
        <ProfilePortrait
          src={profile.photoUrl}
          tone={profile.portraitTone}
          className={feature ? "aspect-[16/10] sm:aspect-[16/9]" : "aspect-[16/9]"}
        />
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <Badge tone="coral" icon={<UserRound />}>
            Person
          </Badge>
          {!hideCompatibility && profile.compatibility && (
            <CompatibilityRing estimate={profile.compatibility} size="sm" onImage />
          )}
        </div>
        {decision && (
          <span className="absolute bottom-3 left-3">
            <Badge
              tone={decision === "interested" ? "coral" : "neutral"}
              size="md"
              className="shadow-sm"
            >
              {decision === "interested" ? "You're interested" : "Not for you"}
            </Badge>
          </span>
        )}
      </div>

      <div className={cn("flex flex-1 flex-col gap-3", feature ? "p-5" : "p-4")}>
        <div>
          <Heading id={headingId} className="text-subheading font-semibold text-ink">
            {profile.displayName}
            {profile.age !== undefined && (
              <span className="font-normal text-ink-muted">, {profile.age}</span>
            )}
          </Heading>
          <p className="text-body-sm text-ink-muted">
            {profile.occupation.title ? (
              <>
                {profile.occupation.title}
                <span className="sr-only">
                  {" "}
                  ({occupationCategoryLabel[profile.occupation.category]})
                </span>
              </>
            ) : (
              occupationCategoryLabel[profile.occupation.category]
            )}
          </p>
          {profile.modes && profile.modes.length > 0 && (
            <p className="mt-1 text-caption font-medium text-coral-700">
              {profile.modes.map((mode) => userModeLabel[mode]).join(" · ")}
            </p>
          )}
        </div>

        {profile.bio && (
          <p className={cn("text-body-sm text-ink", feature ? "line-clamp-3" : "line-clamp-2")}>
            {profile.bio}
          </p>
        )}

        {(profile.preferredLocalities || profile.budget || profile.moveInFrom) && (
          <div className="flex flex-col gap-1.5">
            {profile.preferredLocalities && (
              <LocationDisplay localities={profile.preferredLocalities} />
            )}
            {profile.budget && <BudgetDisplay budget={profile.budget} />}
            {profile.moveInFrom && <MoveInDisplay date={profile.moveInFrom} />}
          </div>
        )}

        {profile.lifestyleTags && profile.lifestyleTags.length > 0 && (
          <TagList
            label="Lifestyle"
            kind="lifestyle"
            items={profile.lifestyleTags}
            limit={feature ? 5 : 3}
          />
        )}
        {!profile.lifestyleTags && profile.lifestyle && (
          <TagList
            label="Lifestyle"
            kind="lifestyle"
            items={lifestyleTags(profile.lifestyle)}
            limit={feature ? 5 : 3}
          />
        )}
        {feature && profile.interests.length > 0 && (
          <TagList label="Interests" kind="interest" items={profile.interests} limit={4} />
        )}
        {profile.verification && <VerificationBadges checks={profile.verification} />}

        {hasActions && (
          <div className={cn("mt-auto grid grid-cols-2 gap-2", feature ? "pt-3" : "pt-2")}>
            {onViewProfile && (
              <Button
                variant="ghost"
                size="md"
                className="col-span-2"
                onClick={onViewProfile}
                aria-label={`View full profile: ${profile.displayName}`}
              >
                View full profile
              </Button>
            )}
            {onPass && (
              <Button
                variant="secondary"
                size={feature ? "lg" : "md"}
                className={cn(!onInterested && "col-span-2")}
                leadingIcon={<X aria-hidden="true" className="hidden size-5 @[19rem]:block" />}
                onClick={onPass}
                disabled={actionsDisabled}
                aria-pressed={decision === "passed"}
                aria-label={`Not for me: ${profile.displayName}`}
              >
                Not for me
              </Button>
            )}
            {onInterested && (
              <Button
                variant="accent"
                size={feature ? "lg" : "md"}
                className={cn(!onPass && "col-span-2")}
                leadingIcon={<Heart aria-hidden="true" className="hidden size-5 @[19rem]:block" />}
                onClick={onInterested}
                disabled={actionsDisabled}
                aria-pressed={decision === "interested"}
                aria-label={`Interested: ${profile.displayName}`}
              >
                Interested
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
