import { Leaf, Lock } from "lucide-react";
import { LifestyleSummary } from "@/components/product/lifestyle-summary";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { OwnerLifestyle } from "@/lib/lifestyle/types";
import { buildLifestyleSummary } from "@/lib/lifestyle/values";

/** My profile → Lifestyle: what's shared, how much stays private, and a way in. */
export function LifestyleCard({
  lifestyle,
  visibility,
}: {
  lifestyle: OwnerLifestyle | null;
  visibility: "DISCOVERABLE" | "LIMITED" | "HIDDEN";
}) {
  if (!lifestyle) {
    return (
      <Card className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-heading font-semibold text-ink">
          <Leaf aria-hidden="true" className="size-5" />
          Lifestyle
        </h2>
        <p className="mt-1 text-body-sm text-ink-muted">
          Share how you live day to day — sleep, cleaning, guests, noise and more — so people can
          see whether your habits fit. Only 4 questions are required, and sensitive ones stay
          private unless you choose otherwise.
        </p>
        <ButtonLink href="/profile/lifestyle" className="mt-4">
          Answer lifestyle questions
        </ButtonLink>
      </Card>
    );
  }

  const shared = buildLifestyleSummary(lifestyle.answers, lifestyle.settings, "DISCOVERABLE");
  const notShared = lifestyle.progress.answered - shared.items.length;
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-heading font-semibold text-ink">
          <Leaf aria-hidden="true" className="size-5" />
          Lifestyle
        </h2>
        <ButtonLink href="/profile/lifestyle" variant="soft" size="sm">
          Edit lifestyle
        </ButtonLink>
      </div>
      <p className="mt-1 mb-4 text-body-sm text-ink-muted">
        {lifestyle.progress.answered} of {lifestyle.progress.total} questions answered.{" "}
        {visibility === "DISCOVERABLE"
          ? "Shown on your profile:"
          : "Your profile isn't Discoverable, so none of this is shown to others right now. Set to show:"}
      </p>
      <LifestyleSummary
        summary={shared}
        variant="full"
        emptyText="None of your answers are set to show on your profile."
      />
      {notShared > 0 && (
        <p className="mt-4 flex items-center gap-2 text-caption text-ink-muted">
          <Lock aria-hidden="true" className="size-3.5" />
          {notShared} {notShared === 1 ? "answer is" : "answers are"} private or for matches only.
        </p>
      )}
    </Card>
  );
}
