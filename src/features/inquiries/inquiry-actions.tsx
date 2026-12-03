"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { postJson } from "@/features/auth/api-client";
import { ACCEPTED_IS_NOT, ACTION_LABELS } from "@/lib/inquiries/lifecycle";
import type { InquiryAction, InquiryStatus } from "@/lib/inquiries/types";
import { INQUIRY_LIMITS_COPY } from "@/lib/inquiries/validation";

interface Confirmation {
  title: string;
  body: string;
  confirm: string;
  busy: string;
  danger?: boolean;
}

const CONFIRM: Record<Exclude<InquiryAction, "view">, Confirmation> = {
  accept: {
    title: "Accept this inquiry?",
    body: `You're telling them you're open to talking further about this room. ${ACCEPTED_IS_NOT} No contact details are shared and no conversation is started.`,
    confirm: "Accept",
    busy: "Accepting…",
  },
  decline: {
    title: "Decline this inquiry?",
    body: "They'll see that it was declined, and they can't send another inquiry about this listing. This can't be undone.",
    confirm: "Decline",
    busy: "Declining…",
    danger: true,
  },
  withdraw: {
    title: "Withdraw your inquiry?",
    body: `The provider will see that you withdrew it. You can ask about this room again later — ${INQUIRY_LIMITS_COPY}.`,
    confirm: "Withdraw",
    busy: "Withdrawing…",
    danger: true,
  },
  close: {
    title: "Close this inquiry?",
    body: "Closing means you're done with it. It can't be reopened.",
    confirm: "Close inquiry",
    busy: "Closing…",
  },
};

const DONE: Record<InquiryAction, string> = {
  view: "Marked as viewed",
  accept: "Inquiry accepted",
  decline: "Inquiry declined",
  withdraw: "Inquiry withdrawn",
  close: "Inquiry closed",
};

/**
 * The buttons for what the viewer may do now. Which actions exist comes from the server
 * (`actions`); every change is confirmed except "Mark as viewed", and the server re-checks it.
 */
export function InquiryActions({
  inquiryId,
  actions,
  subject,
  showMarkViewed = false,
  onChanged,
}: {
  inquiryId: string;
  actions: InquiryAction[];
  /** Who or what the inquiry is about, for button labels read by screen readers. */
  subject: string;
  showMarkViewed?: boolean;
  onChanged: (status: InquiryStatus) => void;
}) {
  const toast = useToast();
  const [pending, setPending] = useState<Exclude<InquiryAction, "view"> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: InquiryAction) => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ status: InquiryStatus; changed: boolean }>(
      `/api/inquiries/${inquiryId}/${action}`,
    );
    setBusy(false);
    if (!result.ok) {
      if (pending) setError(result.message);
      else toast({ title: "That didn't work", description: result.message });
      return;
    }
    setPending(null);
    toast({ tone: "success", title: DONE[action] });
    onChanged(result.data.status);
  };

  // The detail page marks an inquiry viewed when the owner opens it, so it hides the button.
  const visible = actions.filter((action) => action !== "view" || showMarkViewed);
  if (visible.length === 0) return null;
  const confirmation = pending ? CONFIRM[pending] : null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {visible.map((action) => (
          <Button
            key={action}
            size="sm"
            variant={action === "accept" ? "primary" : "secondary"}
            disabled={busy}
            onClick={() => (action === "view" ? void run(action) : setPending(action))}
          >
            {ACTION_LABELS[action]}
            <span className="sr-only">: {subject}</span>
          </Button>
        ))}
      </div>
      <Modal
        open={pending !== null}
        onClose={() => {
          if (!busy) {
            setPending(null);
            setError(null);
          }
        }}
        title={confirmation?.title ?? ""}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant={confirmation?.danger ? "danger" : "primary"}
              onClick={() => pending && void run(pending)}
              disabled={busy}
            >
              {busy ? confirmation?.busy : confirmation?.confirm}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-body-sm text-ink-muted">
          <p>{confirmation?.body}</p>
          {error && (
            <p role="alert" className="font-medium text-danger-700">
              {error}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
