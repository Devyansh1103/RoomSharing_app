"use client";

import { HeartHandshake } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { PublicProfile } from "@/lib/profile/types";

export interface NewMatch {
  id: string;
  person: PublicProfile;
}

/**
 * "It's a match". Opened only with a match id the server returned for a like that it found to
 * be mutual — the browser never infers a match on its own.
 */
export function MatchDialog({ match, onClose }: { match: NewMatch | null; onClose: () => void }) {
  const name = match?.person.displayName.split(" ")[0] ?? "";
  return (
    <Modal
      open={match !== null}
      onClose={onClose}
      title="It's a match"
      description={match ? `You and ${name} are both interested.` : undefined}
      size="sm"
      footer={
        match && (
          <>
            <Button variant="secondary" onClick={onClose}>
              Keep browsing
            </Button>
            <ButtonLink href={`/matches/${match.id}`}>View match</ButtonLink>
          </>
        )
      }
    >
      {match && (
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <div className="relative">
            <Avatar name={match.person.displayName} src={match.person.photo?.url} size="xl" />
            <span className="absolute -right-1 -bottom-1 inline-flex size-9 items-center justify-center rounded-full bg-coral-600 text-ink-inverse shadow-sm">
              <HeartHandshake aria-hidden="true" className="size-5" />
            </span>
          </div>
          <p className="text-body-sm text-ink-muted">
            You can now see each other&apos;s full profile, the details you each share with matches,
            and how your preferences line up. You&apos;ll find {name} in Matches.
          </p>
        </div>
      )}
    </Modal>
  );
}
