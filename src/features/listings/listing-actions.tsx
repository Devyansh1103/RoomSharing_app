"use client";

import {
  Archive,
  CalendarCheck,
  CirclePause,
  CirclePlay,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/form-controls";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { deleteJson, postJson, type ApiFailure } from "@/features/auth/api-client";
import { Spinner } from "@/features/auth/spinner";
import { OWNER_TRANSITIONS, type OwnerAction } from "@/lib/listings/catalog";
import type { OwnerListing } from "@/lib/listings/types";

export type ListingCommand = OwnerAction | "delete";

export const commandIcon: Record<ListingCommand, ReactNode> = {
  submit: <Send aria-hidden="true" className="size-4" />,
  withdraw: <Undo2 aria-hidden="true" className="size-4" />,
  pause: <CirclePause aria-hidden="true" className="size-4" />,
  resume: <CirclePlay aria-hidden="true" className="size-4" />,
  archive: <Archive aria-hidden="true" className="size-4" />,
  restore: <RotateCcw aria-hidden="true" className="size-4" />,
  confirmAvailability: <CalendarCheck aria-hidden="true" className="size-4" />,
  delete: <Trash2 aria-hidden="true" className="size-4" />,
};

export const commandLabel = (command: ListingCommand) =>
  command === "delete" ? "Delete draft" : OWNER_TRANSITIONS[command].label;

/** Commands that change visibility or lose work are confirmed first. */
const confirmations: Partial<
  Record<ListingCommand, { title: string; body: string; confirm: string; danger?: boolean }>
> = {
  submit: {
    title: "Submit this listing for review?",
    body: "It's checked before other members can see it. You can't edit it while it's being reviewed, but you can withdraw it.",
    confirm: "Submit for review",
  },
  withdraw: {
    title: "Withdraw from review?",
    body: "It goes back to your drafts so you can edit it. You'll need to submit it again.",
    confirm: "Withdraw",
  },
  pause: {
    title: "Pause this listing?",
    body: "It's hidden from other members until you resume it. Nothing else changes.",
    confirm: "Pause listing",
  },
  archive: {
    title: "Archive this listing?",
    body: "It's hidden from other members and can't be edited. You can move it back to drafts later, and it will be reviewed again before it's published.",
    confirm: "Archive listing",
  },
  delete: {
    title: "Delete this draft?",
    body: "The draft and its photos are deleted permanently. This can't be undone.",
    confirm: "Delete draft",
    danger: true,
  },
};

const successMessage: Record<ListingCommand, { title: string; description?: string }> = {
  submit: {
    title: "Submitted for review",
    description: "It will be visible to members once it's approved.",
  },
  withdraw: { title: "Moved back to drafts" },
  pause: { title: "Listing paused", description: "It's hidden from other members." },
  resume: { title: "Listing resumed", description: "Members can see it again." },
  archive: { title: "Listing archived" },
  restore: { title: "Moved back to drafts", description: "Submit it again when it's ready." },
  confirmAvailability: { title: "Availability confirmed" },
  delete: { title: "Draft deleted" },
};

const endpoint = (id: string, action: OwnerAction) =>
  `/api/listings/${id}/${action === "confirmAvailability" ? "confirm-availability" : action}`;

/** The current listing some 409 responses carry, so the screen can catch up with reality. */
export function currentListingOf(failure: ApiFailure): OwnerListing | null {
  const body = failure.body as { listing?: OwnerListing } | null | undefined;
  return body?.listing ?? null;
}

export interface ListingTarget {
  id: string;
  title: string | null;
}

/**
 * Runs lifecycle commands for one or more listings, with confirmation where it matters and
 * an authority confirmation on submit (KB §8). The server decides whether a command is
 * allowed; nothing is shown as done until it has answered.
 */
export function useListingCommands({
  onChanged,
}: {
  /** Called with the updated listing (null after a delete). */
  onChanged: (target: ListingTarget, listing: OwnerListing | null, command: ListingCommand) => void;
}) {
  const toast = useToast();
  const [pending, setPending] = useState<{ target: ListingTarget; command: ListingCommand } | null>(
    null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string; problems?: string[] } | null>(
    null,
  );
  const [authority, setAuthority] = useState(false);
  const [authorityError, setAuthorityError] = useState(false);

  function request(target: ListingTarget, command: ListingCommand) {
    setError(null);
    if (confirmations[command]) {
      setAuthority(false);
      setAuthorityError(false);
      setPending({ target, command });
      return;
    }
    void perform(target, command);
  }

  async function perform(target: ListingTarget, command: ListingCommand) {
    setBusy(target.id);
    const result =
      command === "delete"
        ? await deleteJson<{ deleted: boolean }>(`/api/listings/${target.id}`)
        : await postJson<{ listing: OwnerListing }>(
            endpoint(target.id, command),
            command === "submit" ? { confirmAuthority: true } : {},
          );
    setBusy(null);
    setPending(null);
    if (result.ok) {
      const listing =
        command === "delete" ? null : (result.data as { listing: OwnerListing }).listing;
      toast({ ...successMessage[command], tone: "success" });
      onChanged(target, listing, command);
      return;
    }
    const current = currentListingOf(result);
    if (current) onChanged(target, current, command);
    setError({
      id: target.id,
      message: result.message,
      problems: result.fieldErrors ? Object.values(result.fieldErrors) : undefined,
    });
  }

  const confirm = pending ? confirmations[pending.command] : undefined;
  const dialog = (
    <Modal
      open={Boolean(pending && confirm)}
      onClose={() => (busy ? undefined : setPending(null))}
      title={confirm?.title ?? ""}
      description={pending?.target.title ?? undefined}
      size="sm"
      footer={
        pending &&
        confirm && (
          <>
            <Button variant="secondary" onClick={() => setPending(null)} disabled={Boolean(busy)}>
              Cancel
            </Button>
            <Button
              variant={confirm.danger ? "danger" : "primary"}
              disabled={Boolean(busy)}
              leadingIcon={busy ? <Spinner /> : commandIcon[pending.command]}
              onClick={() => {
                if (pending.command === "submit" && !authority) {
                  setAuthorityError(true);
                  return;
                }
                void perform(pending.target, pending.command);
              }}
            >
              {busy ? "Working…" : confirm.confirm}
            </Button>
          </>
        )
      }
    >
      <p className="text-body-sm text-ink-muted">{confirm?.body}</p>
      {pending?.command === "submit" && (
        <div className="mt-4 flex flex-col gap-2">
          <Checkbox
            label="I own this place, or I'm allowed to list it, and the details and photos are accurate."
            checked={authority}
            onChange={(event) => {
              setAuthority(event.target.checked);
              setAuthorityError(false);
            }}
            aria-invalid={authorityError || undefined}
          />
          {authorityError && (
            <p role="alert" className="text-caption font-medium text-danger-700">
              Please confirm this to submit the listing.
            </p>
          )}
        </div>
      )}
    </Modal>
  );

  return { request, busy, error, clearError: () => setError(null), dialog };
}
