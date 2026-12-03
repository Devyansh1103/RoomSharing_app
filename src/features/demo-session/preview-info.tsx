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
      description="Early access: discovery and matches are real; messages are still samples."
      size="sm"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="space-y-5 text-body-sm text-ink-muted">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Your account, profile, listings, the people and rooms in Discover, your matches and your
            room inquiries are real. When two people are both interested, it&apos;s a match. Nobody
            is notified yet.
          </li>
          <li>
            Messages and the room previews on Home are fictional sample data; messages and settings
            there are not saved or sent to anyone.
          </li>
          <li>
            Compatibility on your matches is calculated from what you each share. Numbers on sample
            screens are hand-written examples.
          </li>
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
              description: "Sample messages and room suggestions.",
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
