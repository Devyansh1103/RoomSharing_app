"use client";

import { Heart, X } from "lucide-react";
import Link from "next/link";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import {
  PublicProfileDetails,
  toCardData,
} from "@/features/profile/components/public-profile-preview";
import type { RoommateActionValue } from "@/lib/discovery/types";
import type { PublicProfile } from "@/lib/profile/types";

/** A discovery candidate's full public profile, without leaving the deck. */
export function PersonModal({
  person,
  busy,
  onClose,
  onDecide,
}: {
  person: PublicProfile | null;
  busy: boolean;
  onClose: () => void;
  onDecide: (person: PublicProfile, action: RoommateActionValue) => void;
}) {
  return (
    <Modal
      open={person !== null}
      onClose={onClose}
      title={person ? `${person.displayName}'s profile` : "Profile"}
      size="lg"
      footer={
        person && (
          <>
            <Button
              variant="secondary"
              disabled={busy}
              leadingIcon={<X aria-hidden="true" className="size-4" />}
              onClick={() => onDecide(person, "PASS")}
            >
              Not for me
            </Button>
            <Button
              variant="accent"
              disabled={busy}
              leadingIcon={<Heart aria-hidden="true" className="size-4" />}
              onClick={() => onDecide(person, "LIKE")}
            >
              Interested
            </Button>
          </>
        )
      }
    >
      {person && (
        <div className="flex flex-col gap-4">
          <RoommateProfileCard
            profile={toCardData(person)}
            variant="feature"
            hideCompatibility
            headingLevel="h3"
          />
          <PublicProfileDetails profile={person} />
          {person.detailsRestricted && (
            <p className="text-body-sm text-ink-muted">
              {person.displayName.split(" ")[0]} shares a limited profile, so some details
              aren&apos;t shown.
            </p>
          )}
          <Link
            href={`/discover/roommates/${person.id}`}
            className="text-body-sm font-semibold text-primary-700 underline underline-offset-2"
          >
            Open profile page
          </Link>
        </div>
      )}
    </Modal>
  );
}
