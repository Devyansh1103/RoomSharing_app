"use client";

import { ExternalLink, Inbox } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/feedback/states";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, describedBy } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { postJson } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { formatDayAndTime } from "@/lib/format";
import { VERIFICATION_LIMITS } from "@/lib/verification/catalog";
import type { ReviewQueueItem } from "@/lib/verification/types";
import { CheckStatusBadge } from "./shared";

/**
 * Listing review queue (Phase 12) — the minimum reviewers need: take a request, look at the
 * listing as members see it, approve or decline with a note for the owner. Not the admin
 * console (Phase 15). The server checks the reviewer role on every action.
 */
export function ReviewQueue({ initial }: { initial: ReviewQueueItem[] }) {
  const [queue, setQueue] = useState(initial);
  return (
    <PageContainer width="narrow">
      <ButtonLink href="/settings/verification" variant="ghost" size="sm" className="-ml-3 mb-2">
        Verification
      </ButtonLink>
      <PageHeader
        title="Listing review queue"
        description="Oldest first. You won't see your own listings here."
      />
      <Card className="mt-4 p-4 text-caption text-ink-muted">
        <p className="font-semibold text-ink">What a review checks (proposed checklist)</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>
            The title, description, rent, charges and terms are clear and don&apos;t contradict each
            other.
          </li>
          <li>The photos show the kind of space described.</li>
          <li>The area and availability are stated plainly.</li>
          <li>Nothing asks for payment before a viewing, or moves people off the platform.</li>
        </ul>
        <p className="mt-2">
          A review doesn&apos;t check ownership, the right to let, or the property&apos;s condition.
          Don&apos;t ask owners for documents.
        </p>
      </Card>
      {queue.length === 0 ? (
        <EmptyState
          icon={<Inbox />}
          className="mt-6"
          title="Nothing to review"
          description="New requests appear here when owners ask for a review."
        />
      ) : (
        <ul className="mt-6 space-y-4">
          {queue.map((item) => (
            <li key={item.id}>
              <QueueItem item={item} onQueue={setQueue} />
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}

function QueueItem({
  item,
  onQueue,
}: {
  item: ReviewQueueItem;
  onQueue: (queue: ReviewQueueItem[]) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const noteId = `note-${item.id}`;

  const act = async (path: "start" | "decision", body: unknown, done: string) => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ queue: ReviewQueueItem[] }>(
      `/api/review/verifications/${item.id}/${path}`,
      body,
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.fieldErrors?.note ?? result.message);
      return;
    }
    toast({ tone: "success", title: done });
    onQueue(result.data.queue);
  };

  const title = item.listing.title?.trim() || "Untitled listing";
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-subheading font-semibold text-ink">{title}</h2>
          <p className="text-caption text-ink-muted">
            {item.listing.city ?? "—"}
            {item.submittedAt && ` · asked ${formatDayAndTime(item.submittedAt)}`}
            {item.listing.status !== "ACTIVE" && " · listing isn't live right now"}
          </p>
        </div>
        <CheckStatusBadge status={item.status} />
      </div>
      <ButtonLink
        href={`/discover/rooms/${item.listing.id}`}
        target="_blank"
        variant="ghost"
        size="sm"
        className="-ml-3 mt-1"
        trailingIcon={<ExternalLink aria-hidden="true" className="size-4" />}
      >
        Open the listing as members see it
      </ButtonLink>
      {error && (
        <FormAlert tone="error" className="mt-2">
          {error}
        </FormAlert>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {item.status === "PENDING" ? (
          <Button size="sm" disabled={busy} onClick={() => void act("start", {}, "Review started")}>
            Start review
          </Button>
        ) : item.inReviewByYou ? (
          <>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void act("decision", { decision: "VERIFIED" }, "Listing approved")}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => setDeclining((v) => !v)}
              aria-expanded={declining}
            >
              Decline…
            </Button>
          </>
        ) : (
          <p className="text-caption text-ink-muted">Another reviewer is working on this one.</p>
        )}
      </div>
      {declining && item.inReviewByYou && (
        <form
          className="mt-3 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act("decision", { decision: "REJECTED", note }, "Review declined");
          }}
        >
          <Field
            id={noteId}
            label="Note for the owner"
            helper="Only the owner sees this. Say what to change; don't include personal details."
          >
            <textarea
              id={noteId}
              value={note}
              maxLength={VERIFICATION_LIMITS.decisionNoteMax}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              aria-describedby={describedBy(noteId, { helper: true })}
              className="w-full rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-body-sm text-ink"
            />
          </Field>
          <Button type="submit" size="sm" variant="danger" disabled={busy || !note.trim()}>
            Decline with this note
          </Button>
        </form>
      )}
    </Card>
  );
}
