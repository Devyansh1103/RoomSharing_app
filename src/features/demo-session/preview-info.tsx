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
      description="Early access: your account is real; the people and rooms are samples."
      size="sm"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="space-y-5 text-body-sm text-ink-muted">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Other people, rooms, matches and messages you see are fictional sample data.</li>
          <li>
            Your account is real, but likes, saves, messages and settings in the app are not saved
            or sent to anyone yet.
          </li>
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
