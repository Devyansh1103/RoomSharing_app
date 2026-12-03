"use client";

import { ArrowLeft, Bookmark, Info } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { PageContainer } from "@/components/layout/page";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AskAboutRoom } from "@/features/inquiries/ask-about-room";
import { PublicListingView } from "@/features/listings/public-listing-view";
import { cn } from "@/lib/cn";
import type { ListingDetailResponse } from "@/lib/discovery/types";
import type { ListingInquiryState } from "@/lib/inquiries/types";
import { useSaveListing } from "./use-save-listing";

/**
 * A listing as members see it (the Phase 6 public view, D60), with Save and — for anyone but
 * its owner — "Ask about this room" (the Phase 9 inquiry). `inquiry` is null for the owner.
 */
export function RoomDetail({
  detail,
  inquiry,
}: {
  detail: ListingDetailResponse;
  inquiry: ListingInquiryState | null;
}) {
  const { listing, own } = detail;
  const [saved, setSaved] = useState(listing.saved);
  const onChange = useCallback((_id: string, next: boolean) => setSaved(next), []);
  const save = useSaveListing(onChange);
  const busy = save.busy.has(listing.id);

  return (
    <PageContainer width="narrow">
      <Link
        href="/discover/rooms"
        className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-700 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Back to rooms
      </Link>

      <div className="mt-4 flex flex-col gap-6">
        {own ? (
          <Card tone="sage" className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <p className="flex items-start gap-2 text-body-sm text-ink">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              This is your listing, as other members see it. It doesn&apos;t appear in your own
              discovery.
            </p>
            <ButtonLink href={`/listings/${listing.id}`} variant="secondary" className="sm:ml-auto">
              Manage listing
            </ButtonLink>
          </Card>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={saved ? "soft" : "primary"}
              aria-pressed={saved}
              disabled={busy}
              leadingIcon={
                <Bookmark aria-hidden="true" className={cn("size-4", saved && "fill-current")} />
              }
              onClick={() => save.toggle(listing.id, saved)}
            >
              {saved ? "Saved" : "Save this room"}
            </Button>
            <p className="text-caption text-ink-muted">
              Saving keeps it under Saved rooms. It doesn&apos;t contact the provider.
            </p>
          </div>
        )}
        {!own && inquiry && (
          <AskAboutRoom listingId={listing.id} listingTitle={listing.title} state={inquiry} />
        )}
        <PublicListingView listing={listing} headingLevel="h1" />
      </div>
    </PageContainer>
  );
}
