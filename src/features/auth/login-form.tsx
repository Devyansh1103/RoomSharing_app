"use client";

import { LogIn } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { describedBy, Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form-controls";
import type { PublicUser } from "@/lib/auth/types";
import { fieldErrors, loginSchema } from "@/lib/auth/validation";
import { postJson } from "./api-client";
import { FormAlert } from "./form-alert";
import { PasswordInput } from "./password-input";
import { Spinner } from "./spinner";

export interface LoginFormProps {
  /** Validated, same-site destination after sign-in. */
  next: string;
  reason?: "expired" | "signed-out";
}

type Errors = Partial<Record<"email" | "password", string>>;

export function LoginForm({ next, reason }: LoginFormProps) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [showResetInfo, setShowResetInfo] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);

  const emailId = `${id}-email`;
  const passwordId = `${id}-password`;

  function validate(): Errors {
    const parsed = loginSchema.safeParse({ email, password });
    return parsed.success ? {} : (fieldErrors(parsed.error) as Errors);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || succeeded) return;
    setFormError(null);

    const clientErrors = validate();
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) {
      document.getElementById(clientErrors.email ? emailId : passwordId)?.focus();
      return;
    }

    setSubmitting(true);
    const result = await postJson<{ user: PublicUser }>("/api/auth/login", { email, password });

    if (result.ok) {
      setSucceeded(true);
      // Full navigation so the signed-in shell renders fresh from the server.
      window.location.replace(next);
      return;
    }

    setSubmitting(false);
    if (result.code === "VALIDATION_ERROR" && result.fieldErrors) {
      setErrors(result.fieldErrors as Errors);
    }
    setFormError(result.message);
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5" aria-busy={submitting}>
      {reason === "expired" && !formError && (
        <FormAlert tone="info">Your session has ended. Please sign in again to continue.</FormAlert>
      )}
      {reason === "signed-out" && !formError && (
        <FormAlert tone="success">You&apos;ve signed out. See you soon.</FormAlert>
      )}
      {formError && (
        <FormAlert ref={alertRef} tone="error">
          {formError}
        </FormAlert>
      )}
      {succeeded && <FormAlert tone="success">Signed in. Taking you there…</FormAlert>}

      <Field id={emailId} label="Email address" error={errors.email}>
        <Input
          id={emailId}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (errors.email) setErrors((current) => ({ ...current, email: undefined }));
          }}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={describedBy(emailId, { error: errors.email })}
          disabled={submitting || succeeded}
        />
      </Field>

      <div className="flex flex-col gap-1.5">
        <Field id={passwordId} label="Password" error={errors.password}>
          <PasswordInput
            id={passwordId}
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
            }}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={describedBy(passwordId, { error: errors.password })}
            disabled={submitting || succeeded}
          />
        </Field>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowResetInfo((value) => !value)}
            aria-expanded={showResetInfo}
            aria-controls={`${id}-reset-info`}
            className="rounded-sm text-label font-semibold text-primary-700 underline-offset-2 hover:underline"
          >
            Forgot password?
          </button>
        </div>
        <div id={`${id}-reset-info`} hidden={!showResetInfo}>
          <FormAlert tone="info">
            Password reset isn&apos;t available yet — it arrives with email verification in a later
            release. If you&apos;re locked out, wait a few minutes and try again.
          </FormAlert>
        </div>
      </div>

      <Button
        type="submit"
        size="lg"
        fullWidth
        disabled={submitting || succeeded}
        leadingIcon={
          submitting || succeeded ? <Spinner /> : <LogIn aria-hidden="true" className="size-4.5" />
        }
      >
        {submitting || succeeded ? "Signing in…" : "Sign in"}
      </Button>

      <p className="text-center text-body-sm text-ink-muted">
        New here?{" "}
        <Link
          href={next === "/home" ? "/signup" : `/signup?next=${encodeURIComponent(next)}`}
          className="font-semibold text-primary-700 underline-offset-2 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
