"use client";

import { CircleCheck, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { describedBy, Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/form-controls";
import { Modal } from "@/components/ui/modal";
import { postJson } from "@/features/auth/api-client";
import { ACCEPTED_IS_NOT, statusCopy } from "@/lib/inquiries/lifecycle";
import type { ListingInquiryState, SentInquiry } from "@/lib/inquiries/types";
import {
  INQUIRY_LIMITS,
  INQUIRY_LIMITS_COPY,
  messageProblem,
  normaliseMessage,
} from "@/lib/inquiries/validation";
import { InquiryStatusBadge } from "./inquiry-status";

/** Ideas shown next to the box. They're suggestions only; nothing is filled in for you. */
const IDEAS = [
  "a little about you — what you do, and your routine",
  "when you'd like to move in, and for how long",
  "anything you'd like to know about the room or the people living there",
];

/**
 * "Ask about this room" on a listing page (Phase 9). Sends an inquiry to the listing's provider,
 * or shows the one already sent. Separate from saving the listing and from roommate matches.
 */
export function AskAboutRoom({
  listingId,
  listingTitle,
  state,
}: {
  listingId: string;
  listingTitle: string;
  state: ListingInquiryState;
}) {
  const [open, setOpen] = useState(false);

  if (state.kind === "active") {
    const copy = statusCopy("requester", state.inquiry.status);
    return (
      <Card className="flex flex-col gap-3 p-4" data-testid="inquiry-panel">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-body-sm font-semibold text-ink">You asked about this room</p>
          <InquiryStatusBadge role="requester" status={state.inquiry.status} size="sm" />
        </div>
        <p className="text-caption text-ink-muted">{copy.explanation}</p>
        <div>
          <ButtonLink href={`/inquiries/${state.inquiry.id}`} variant="secondary" size="sm">
            View your inquiry
          </ButtonLink>
        </div>
      </Card>
    );
  }

  if (state.kind === "blocked") {
    return (
      <Card className="p-4" data-testid="inquiry-panel">
        <p className="text-body-sm font-semibold text-ink">You can&apos;t ask about this room</p>
        <p className="mt-1 text-caption text-ink-muted">
          {state.reason === "declined"
            ? "The provider declined your earlier inquiry about this listing."
            : `You've sent ${INQUIRY_LIMITS.perListingTotal} inquiries about this listing, which is the most allowed.`}{" "}
          <Link href="/inquiries/sent" className="font-semibold text-primary-700 hover:underline">
            See your sent inquiries
          </Link>
          .
        </p>
      </Card>
    );
  }

  return (
    <Card
      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
      data-testid="inquiry-panel"
    >
      <div className="flex-1">
        <p className="text-body-sm font-semibold text-ink">Interested in this room?</p>
        <p className="mt-0.5 text-caption text-ink-muted">
          Send the provider an inquiry. They see your public profile and your note — never your
          email or phone number.
        </p>
      </div>
      <Button
        leadingIcon={<MessageSquareText aria-hidden="true" className="size-4" />}
        onClick={() => setOpen(true)}
      >
        Ask about this room
      </Button>
      <AskDialog
        // A fresh form each time it opens.
        key={open ? "open" : "closed"}
        open={open}
        onClose={() => setOpen(false)}
        listingId={listingId}
        listingTitle={listingTitle}
      />
    </Card>
  );
}

function AskDialog({
  open,
  onClose,
  listingId,
  listingTitle,
}: {
  open: boolean;
  onClose: () => void;
  listingId: string;
  listingTitle: string;
}) {
  const router = useRouter();
  const id = useId();
  const fieldId = `${id}-message`;
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<{ message: string; href?: string } | null>(null);
  const [sent, setSent] = useState<SentInquiry | null>(null);

  const problem = messageProblem(normaliseMessage(text));
  const fieldError = touched ? (problem ?? undefined) : undefined;

  const send = async () => {
    setTouched(true);
    if (problem) return;
    setBusy(true);
    setServerError(null);
    const result = await postJson<{ inquiry: SentInquiry }>(
      `/api/listings/${listingId}/inquiries`,
      { message: normaliseMessage(text) },
    );
    setBusy(false);
    if (result.ok) {
      setSent(result.data.inquiry);
      return;
    }
    if (result.code === "INQUIRY_EXISTS") {
      const existing = (result.body as { inquiryId?: string } | undefined)?.inquiryId;
      setServerError({
        message: result.message,
        href: existing ? `/inquiries/${existing}` : "/inquiries/sent",
      });
      return;
    }
    if (result.code === "PROFILE_NOT_FOUND" || result.code === "PROFILE_HIDDEN") {
      setServerError({ message: result.message, href: "/profile" });
      return;
    }
    setServerError({ message: result.fieldErrors?.message ?? result.message });
  };

  const close = () => {
    if (busy) return;
    // Once sent, the page shows the new status.
    if (sent) router.refresh();
    onClose();
  };

  if (sent) {
    return (
      <Modal
        open={open}
        onClose={close}
        title="Inquiry sent"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Close
            </Button>
            <ButtonLink href="/inquiries/sent">View sent inquiries</ButtonLink>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-body-sm text-ink-muted">
          <p className="flex items-start gap-2 text-ink">
            <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-600" />
            The provider of “{listingTitle}” can now see your inquiry.
          </p>
          <p>
            You&apos;ll see here when they open it and whether they accept or decline. If they
            accept, it means they&apos;re open to talking further. {ACCEPTED_IS_NOT}
          </p>
          <p>Nobody is notified by email or text, and messaging isn&apos;t available yet.</p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Ask about this room"
      description={`Your inquiry goes to the provider of “${listingTitle}”.`}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void send()} disabled={busy}>
            {busy ? "Sending…" : "Send inquiry"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Field
          id={fieldId}
          label="Introduce yourself"
          optional
          error={fieldError}
          helper={`${text.length}/${INQUIRY_LIMITS.messageMax} characters`}
        >
          <Textarea
            id={fieldId}
            rows={5}
            value={text}
            maxLength={INQUIRY_LIMITS.messageMax}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={`${describedBy(fieldId, { helper: true, error: fieldError })} ${id}-ideas`}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => setTouched(true)}
          />
        </Field>
        <div id={`${id}-ideas`} className="text-caption text-ink-muted">
          <p>You could mention:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {IDEAS.map((idea) => (
              <li key={idea}>{idea}</li>
            ))}
          </ul>
          <p className="mt-2">
            Keep phone numbers, emails and links out — contact details aren&apos;t shared through
            inquiries. The provider sees your public profile, not your email or phone number.
          </p>
          <p className="mt-2">
            You can withdraw a pending inquiry later and ask again — {INQUIRY_LIMITS_COPY}.
          </p>
        </div>
        {serverError && (
          <p role="alert" className="text-body-sm font-medium text-danger-700">
            {serverError.message}{" "}
            {serverError.href && (
              <Link href={serverError.href} className="underline">
                {serverError.href === "/profile" ? "Go to your profile" : "View it"}
              </Link>
            )}
          </p>
        )}
      </form>
    </Modal>
  );
}
