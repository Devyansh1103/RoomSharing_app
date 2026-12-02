"use client";

import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { RadioGroup } from "@/components/ui/form-controls";
import { useDemoSession, type PreviewPersona } from "./demo-session";

export interface PreviewInfoModalProps {
  open: boolean;
  onClose: () => void;
}

/** Explains what the preview is, and lets reviewers switch to first-run (empty) states. */
export function PreviewInfoModal({ open, onClose }: PreviewInfoModalProps) {
  const { persona, setPersona } = useDemoSession();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="About this preview"
      description="A design preview of the app's foundations (Phase 1)."
      size="sm"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="space-y-5 text-body-sm text-ink-muted">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Everyone and everything you see is fictional sample data.</li>
          <li>There is no sign-in yet, and nothing you do is saved or sent to anyone.</li>
          <li>Compatibility numbers are hand-written examples, not calculated results.</li>
          <li>Buttons marked as unavailable explain which feature arrives later.</li>
        </ul>
        <RadioGroup
          name="preview-persona"
          legend="Preview the app as"
          value={persona}
          onChange={(value) => setPersona(value as PreviewPersona)}
          options={[
            {
              value: "returning",
              label: "A returning user",
              description: "Sample matches, messages and listings.",
            },
            {
              value: "new",
              label: "A brand-new user",
              description: "Shows the empty states people see on their first visit.",
            },
          ]}
        />
      </div>
    </Modal>
  );
}
