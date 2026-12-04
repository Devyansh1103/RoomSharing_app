"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/form-controls";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/features/auth/spinner";
import { statusLabel, statusTone, type ConsentText } from "@/lib/verification/catalog";
import type { VerificationStatusValue } from "@/lib/verification/states";

/** A check's status in words (never colour alone). */
export function CheckStatusBadge({ status }: { status: VerificationStatusValue }) {
  return <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>;
}

/** The consent text as a readable list. */
export function ConsentPoints({ consent }: { consent: ConsentText }) {
  return (
    <dl className="space-y-3">
      {consent.points.map((point) => (
        <div key={point.heading}>
          <dt className="text-label font-semibold text-ink">{point.heading}</dt>
          <dd className="mt-0.5 text-body-sm text-ink-muted">{point.text}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Consent before a check starts: what happens, what's kept, why, for how long, and that it can
 * be withdrawn. Nothing starts until the box is ticked and the person presses continue; the
 * server records the version of this text they agreed to.
 */
export function ConsentDialog({
  open,
  consent,
  busy,
  error,
  onClose,
  onAgree,
}: {
  open: boolean;
  consent: ConsentText;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onAgree: () => void;
}) {
  const [checked, setChecked] = useState(false);
  return (
    <Modal
      open={open}
      onClose={() => {
        setChecked(false);
        onClose();
      }}
      title={consent.title}
      description="Please read this before you continue. It's optional."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Not now
          </Button>
          <Button
            onClick={onAgree}
            disabled={!checked || busy}
            leadingIcon={busy ? <Spinner /> : undefined}
          >
            Continue
          </Button>
        </>
      }
    >
      <ConsentPoints consent={consent} />
      <div className="mt-5 rounded-lg bg-surface-muted p-3">
        <Checkbox
          label={consent.agreeLabel}
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
        />
      </div>
      {error && (
        <p role="alert" className="mt-3 text-body-sm font-medium text-danger-700">
          {error}
        </p>
      )}
    </Modal>
  );
}
