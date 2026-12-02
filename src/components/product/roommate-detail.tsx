import { ShieldAlert } from "lucide-react";
import { formatDate } from "@/lib/format";
import { occupationCategoryLabel, userModeLabel } from "@/lib/labels";
import type { RoommateProfile } from "@/types/domain";
import { CompatibilityBreakdown } from "./compatibility";
import {
  BudgetDisplay,
  LocationDisplay,
  MoveInDisplay,
  TagList,
  VerificationExplainer,
  lifestyleEntries,
} from "./details";
import { PortraitPlaceholder } from "./placeholders";

/** Full profile preview shown in a modal from discovery and matches. Discovery-level data only. */
export function RoommateProfileDetail({ profile }: { profile: RoommateProfile }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <PortraitPlaceholder tone={profile.portraitTone} className="size-20 shrink-0 rounded-xl" />
        <div className="min-w-0">
          <p className="text-heading font-semibold text-ink">
            {profile.displayName}
            {profile.age !== undefined && (
              <span className="font-normal text-ink-muted">, {profile.age}</span>
            )}
          </p>
          <p className="text-body-sm text-ink-muted">
            {profile.occupation.title} · {occupationCategoryLabel[profile.occupation.category]}
          </p>
          <p className="mt-0.5 text-caption font-medium text-coral-700">
            {profile.modes.map((mode) => userModeLabel[mode]).join(" · ")}
          </p>
        </div>
      </div>

      <p className="text-body text-ink">{profile.bio}</p>

      <section aria-labelledby={`${profile.id}-fit`} className="rounded-lg bg-coral-50 p-4">
        <h3 id={`${profile.id}-fit`} className="mb-3 text-subheading font-semibold text-ink">
          Compatibility with you
        </h3>
        <CompatibilityBreakdown estimate={profile.compatibility} />
      </section>

      <section aria-labelledby={`${profile.id}-housing`}>
        <h3 id={`${profile.id}-housing`} className="mb-2 text-subheading font-semibold text-ink">
          Housing preferences
        </h3>
        <div className="flex flex-col gap-1.5">
          <LocationDisplay localities={profile.preferredLocalities} showApproxNote />
          <BudgetDisplay budget={profile.budget} />
          <MoveInDisplay date={profile.moveInFrom} />
          <p className="text-body-sm text-ink-muted">Planned stay: {profile.stayDuration}</p>
        </div>
      </section>

      <section aria-labelledby={`${profile.id}-life`}>
        <h3 id={`${profile.id}-life`} className="mb-2 text-subheading font-semibold text-ink">
          Lifestyle
        </h3>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {lifestyleEntries(profile.lifestyle).map((entry) => (
            <div key={entry.key} className="flex justify-between gap-3 border-b border-line py-1.5">
              <dt className="text-body-sm text-ink-muted">{entry.label}</dt>
              <dd className="text-right text-body-sm font-medium text-ink">{entry.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby={`${profile.id}-interests`}>
        <h3 id={`${profile.id}-interests`} className="mb-2 text-subheading font-semibold text-ink">
          Interests
        </h3>
        <TagList label="Interests" kind="interest" items={profile.interests} />
      </section>

      <section aria-labelledby={`${profile.id}-verify`}>
        <h3 id={`${profile.id}-verify`} className="mb-2 text-subheading font-semibold text-ink">
          Verification
        </h3>
        <VerificationExplainer checks={profile.verification} />
      </section>

      <p className="flex items-start gap-2 rounded-lg bg-surface-muted p-3 text-caption text-ink-muted">
        <ShieldAlert aria-hidden="true" className="mt-px size-4 shrink-0 text-primary-700" />
        Meet in a public place first and tell someone you trust. Earliest move-in shown is a
        preference ({formatDate(profile.moveInFrom, true)}), not a promise.
      </p>
    </div>
  );
}
