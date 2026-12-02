import { Home, Lock } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { appliesTo, FIELDS, questionText } from "@/lib/housing/catalog";
import type { OwnerHousing } from "@/lib/housing/types";
import { answerText, contextOf, isAnswered } from "@/lib/housing/values";

/** My profile → Housing: the owner's own summary of every preference, marking what's shared. */
export function HousingCard({
  housing,
  visibility,
}: {
  housing: OwnerHousing | null;
  visibility: "DISCOVERABLE" | "LIMITED" | "HIDDEN";
}) {
  if (!housing) {
    return (
      <Card className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-heading font-semibold text-ink">
          <Home aria-hidden="true" className="size-5" />
          Housing preferences
        </h2>
        <p className="mt-1 text-body-sm text-ink-muted">
          Tell us where you&apos;d like to live, your budget and when you want to move — or what
          you&apos;re offering a flatmate. It helps future suggestions fit what you actually need.
          Only your situation, state and city are required, and your exact address is never asked.
        </p>
        <ButtonLink href="/profile/housing" className="mt-4">
          Set housing preferences
        </ButtonLink>
      </Card>
    );
  }

  const context = contextOf(housing.answers);
  const fields = FIELDS.filter(
    (f) => appliesTo(f, context) && isAnswered(f, housing.answers[f.key]),
  );
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-heading font-semibold text-ink">
          <Home aria-hidden="true" className="size-5" />
          Housing preferences
        </h2>
        <ButtonLink href="/profile/housing" variant="soft" size="sm">
          Edit housing
        </ButtonLink>
      </div>
      <p className="mt-1 mb-3 text-body-sm text-ink-muted">
        {housing.progress.answered} of {housing.progress.total} answered.{" "}
        {visibility === "DISCOVERABLE"
          ? "Items with a lock are not shown to others."
          : "Your profile isn't Discoverable, so none of this is shown to others right now."}
      </p>
      <dl className="divide-y divide-line">
        {fields.map((f) => {
          const shared = housing.settings[f.key]?.visibility === "DISCOVERY";
          return (
            <div key={f.key} className="grid grid-cols-1 gap-0.5 py-2.5 sm:grid-cols-2 sm:gap-4">
              <dt className="flex items-center gap-1.5 text-body-sm text-ink-muted">
                {!shared && <Lock aria-label="Not shown to others" className="size-3.5 shrink-0" />}
                {questionText(f, context)}
              </dt>
              <dd className="text-body-sm font-medium break-words text-ink">
                {answerText(f, housing.answers[f.key]!)}
              </dd>
            </div>
          );
        })}
      </dl>
    </Card>
  );
}
