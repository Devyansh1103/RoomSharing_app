"use client";

import { Heart, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { RoommateProfileDetail } from "@/components/product/roommate-detail";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { RoommateProfile } from "@/types/domain";

export interface ProfilePreviewOptions {
  /** When provided, the modal footer shows the discovery actions. */
  onInterested?: (profile: RoommateProfile) => void;
  onPass?: (profile: RoommateProfile) => void;
  /** Extra footer content, e.g. "Open conversation" on the matches page. */
  footer?: (profile: RoommateProfile) => ReactNode;
}

/** Owns the profile detail modal for a page. */
export function useProfilePreview(options: ProfilePreviewOptions = {}) {
  const [profile, setProfile] = useState<RoommateProfile | null>(null);
  const close = () => setProfile(null);

  const footer = profile ? (
    options.footer ? (
      options.footer(profile)
    ) : options.onInterested || options.onPass ? (
      <>
        {options.onPass && (
          <Button
            variant="secondary"
            leadingIcon={<X aria-hidden="true" className="size-4" />}
            onClick={() => {
              options.onPass?.(profile);
              close();
            }}
          >
            Not for me
          </Button>
        )}
        {options.onInterested && (
          <Button
            variant="accent"
            leadingIcon={<Heart aria-hidden="true" className="size-4" />}
            onClick={() => {
              options.onInterested?.(profile);
              close();
            }}
          >
            Interested
          </Button>
        )}
      </>
    ) : undefined
  ) : undefined;

  return {
    open: setProfile,
    modal: (
      <Modal
        open={profile !== null}
        onClose={close}
        title={profile ? `${profile.displayName}'s profile` : "Profile"}
        size="lg"
        footer={footer}
      >
        {profile && <RoommateProfileDetail profile={profile} />}
      </Modal>
    ),
  };
}
