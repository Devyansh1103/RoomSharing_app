"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Button, ButtonLink } from "@/components/ui/button";
import { RadioGroup } from "@/components/ui/form-controls";
import { postJson } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { Spinner } from "@/features/auth/spinner";
import { LISTING_TYPES, type ListingType } from "@/lib/listings/catalog";
import type { OwnerListing } from "@/lib/listings/types";

/**
 * Step one of a new listing: choose what's being offered. The draft is created on the
 * server straight away (so nothing is lost), then the editor opens.
 */
export function CreateListing() {
  const router = useRouter();
  const [type, setType] = useState<ListingType | "">("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  async function create() {
    if (!type) {
      setProblem("Choose what you're listing.");
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    setBusy(true);
    setProblem(null);
    const result = await postJson<{ listing: OwnerListing }>("/api/listings", {
      details: { listingType: type },
    });
    if (!result.ok) {
      setBusy(false);
      setProblem(result.message);
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    router.push(`/listings/${result.data.listing.id}/edit`);
  }

  return (
    <PageContainer width="narrow">
      <PageHeader
        title="Create a listing"
        description="Your listing stays a private draft until you submit it for review. You can save and come back any time."
      />
      {problem && (
        <FormAlert ref={alertRef} tone="error" className="mt-5">
          {problem}
        </FormAlert>
      )}
      <form
        className="mt-6 flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <RadioGroup
          name="listingType"
          legend="What are you listing?"
          value={type}
          onChange={(value) => {
            setType(value as ListingType);
            setProblem(null);
          }}
          disabled={busy}
          options={LISTING_TYPES.map((t) => ({
            value: t.value,
            label: t.label,
            description: t.description,
          }))}
        />
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:justify-between">
          <ButtonLink href="/listings" variant="ghost">
            Cancel
          </ButtonLink>
          <Button
            type="submit"
            disabled={busy}
            leadingIcon={busy ? <Spinner /> : undefined}
            trailingIcon={busy ? undefined : <ArrowRight aria-hidden="true" className="size-4" />}
          >
            {busy ? "Creating draft…" : "Create draft"}
          </Button>
        </div>
      </form>
    </PageContainer>
  );
}
