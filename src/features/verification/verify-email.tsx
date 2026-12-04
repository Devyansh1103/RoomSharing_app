"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { postJson } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { Spinner } from "@/features/auth/spinner";

/**
 * Confirms an email link. The token is taken out of the address bar straight away (so it isn't
 * left in history or shared by accident) and sent only when the person presses Confirm.
 */
export function VerifyEmail({ token }: { token: string | null }) {
  const [state, setState] = useState<"ready" | "busy" | "done" | "error">("ready");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    window.history.replaceState(null, "", "/verify-email");
  }, []);

  if (!token) {
    return (
      <div className="space-y-4">
        <FormAlert tone="error">
          This link isn&apos;t complete. Open the link from the email again, or ask for a new one in
          Settings.
        </FormAlert>
        <ButtonLink href="/settings/verification" variant="secondary" fullWidth>
          Go to verification settings
        </ButtonLink>
      </div>
    );
  }

  if (state === "done") {
    return (
      <div className="space-y-4 text-center">
        <CircleCheck aria-hidden="true" className="mx-auto size-10 text-success-700" />
        <p role="status" className="text-body text-ink">
          Your email address is confirmed. Thank you.
        </p>
        <ButtonLink href="/settings/verification" fullWidth>
          Continue
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-body-sm text-ink-muted">
        Press the button to confirm that this email address belongs to your account.
      </p>
      {state === "error" && message && <FormAlert tone="error">{message}</FormAlert>}
      <Button
        fullWidth
        disabled={state === "busy"}
        leadingIcon={state === "busy" ? <Spinner /> : undefined}
        onClick={async () => {
          setState("busy");
          const result = await postJson("/api/verification/email/confirm", { token });
          if (result.ok) {
            setState("done");
            return;
          }
          setMessage(result.message);
          setState("error");
        }}
      >
        Confirm my email
      </Button>
      {state === "error" && (
        <ButtonLink href="/settings/verification" variant="secondary" fullWidth>
          Ask for a new link
        </ButtonLink>
      )}
    </div>
  );
}
