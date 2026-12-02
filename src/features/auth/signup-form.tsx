"use client";

import { Check, Circle, UserPlus } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { describedBy, Field } from "@/components/ui/field";
import { Checkbox, Input } from "@/components/ui/form-controls";
import { DEFAULT_AFTER_LOGIN } from "@/lib/auth/redirect";
import type { PublicUser } from "@/lib/auth/types";
import {
  fieldErrors,
  PASSWORD_MIN_LENGTH,
  passwordProblem,
  registerSchema,
} from "@/lib/auth/validation";
import { cn } from "@/lib/cn";
import { postJson } from "./api-client";
import { FormAlert } from "./form-alert";
import { PasswordInput } from "./password-input";
import { Spinner } from "./spinner";

type FieldName =
  "fullName" | "email" | "password" | "confirmPassword" | "acceptTerms" | "confirmAge";
type Errors = Partial<Record<FieldName, string>>;

interface Values {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
  confirmAge: boolean;
}

const FIELD_ORDER: FieldName[] = [
  "fullName",
  "email",
  "password",
  "confirmPassword",
  "acceptTerms",
  "confirmAge",
];

/** Same schema as the API, plus the client-only "confirm password" check. */
function validate(values: Values): Errors {
  const parsed = registerSchema.safeParse(values);
  const errors: Errors = parsed.success ? {} : (fieldErrors(parsed.error) as Errors);
  if (!values.confirmPassword) errors.confirmPassword = "Re-enter your password.";
  else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = "The passwords don't match.";
  }
  return errors;
}

export function SignupForm({ next = DEFAULT_AFTER_LOGIN }: { next?: string }) {
  const id = useId();
  const ids = Object.fromEntries(FIELD_ORDER.map((name) => [name, `${id}-${name}`])) as Record<
    FieldName,
    string
  >;
  const [values, setValues] = useState<Values>({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
    acceptTerms: false,
    confirmAge: false,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<{ message: string; emailTaken: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);
  const busy = submitting || succeeded;

  function update<K extends FieldName>(name: K, value: Values[K]) {
    const nextValues = { ...values, [name]: value };
    setValues(nextValues);
    // Inline validation: once a field has been visited (or a submit attempted), keep its
    // message in sync as the person types, so fixing an error clears it immediately.
    if (touched[name] || submitted) {
      const all = validate(nextValues);
      setErrors((current) => ({
        ...current,
        [name]: all[name],
        ...(name === "password" && (touched.confirmPassword || submitted)
          ? { confirmPassword: all.confirmPassword }
          : {}),
      }));
    }
  }

  function blur(name: FieldName) {
    setTouched((current) => ({ ...current, [name]: true }));
    const all = validate(values);
    setErrors((current) => ({ ...current, [name]: all[name] }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setSubmitted(true);
    setFormError(null);

    const clientErrors = validate(values);
    setErrors(clientErrors);
    const firstInvalid = FIELD_ORDER.find((name) => clientErrors[name]);
    if (firstInvalid) {
      document.getElementById(ids[firstInvalid])?.focus();
      return;
    }

    setSubmitting(true);
    const result = await postJson<{ user: PublicUser }>("/api/auth/register", {
      fullName: values.fullName,
      email: values.email,
      password: values.password,
      acceptTerms: values.acceptTerms,
      confirmAge: values.confirmAge,
    });

    if (result.ok) {
      setSucceeded(true);
      window.location.replace(next);
      return;
    }

    setSubmitting(false);
    if (result.fieldErrors) {
      setErrors((current) => ({ ...current, ...(result.fieldErrors as Errors) }));
    }
    setFormError({ message: result.message, emailTaken: result.code === "EMAIL_TAKEN" });
    requestAnimationFrame(() => alertRef.current?.focus());
  }

  const pwLengthOk = values.password.length >= PASSWORD_MIN_LENGTH;
  const pwOtherOk = pwLengthOk && passwordProblem(values.password, values.email) === null;

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5" aria-busy={submitting}>
      {formError && (
        <FormAlert ref={alertRef} tone="error">
          {formError.message}
          {formError.emailTaken && <SignInHint next={next} />}
        </FormAlert>
      )}
      {succeeded && <FormAlert tone="success">Account created. Taking you in…</FormAlert>}

      <Field id={ids.fullName} label="Full name" error={errors.fullName}>
        <Input
          id={ids.fullName}
          name="fullName"
          autoComplete="name"
          maxLength={100}
          required
          value={values.fullName}
          onChange={(event) => update("fullName", event.target.value)}
          onBlur={() => blur("fullName")}
          aria-invalid={errors.fullName ? true : undefined}
          aria-describedby={describedBy(ids.fullName, { error: errors.fullName })}
          disabled={busy}
        />
      </Field>

      <Field
        id={ids.email}
        label="Email address"
        helper="Used to sign in. Never shown on your profile."
        error={errors.email}
      >
        <Input
          id={ids.email}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={values.email}
          onChange={(event) => update("email", event.target.value)}
          onBlur={() => blur("email")}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={describedBy(ids.email, {
            helper: true,
            error: errors.email,
          })}
          disabled={busy}
        />
      </Field>

      <Field id={ids.password} label="Password" error={errors.password}>
        <PasswordInput
          id={ids.password}
          name="password"
          autoComplete="new-password"
          required
          value={values.password}
          onChange={(event) => update("password", event.target.value)}
          onBlur={() => blur("password")}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? `${ids.password}-error` : `${ids.password}-rules`}
          disabled={busy}
        />
      </Field>
      {!errors.password && (
        <ul id={`${ids.password}-rules`} className="-mt-3 flex flex-col gap-1 text-caption">
          <PasswordRule ok={pwLengthOk}>At least {PASSWORD_MIN_LENGTH} characters</PasswordRule>
          <PasswordRule ok={pwOtherOk}>
            Not a common password, and doesn&apos;t include your email
          </PasswordRule>
          <li className="text-ink-muted">
            Tip: a short phrase of a few words is easy to remember.
          </li>
        </ul>
      )}

      <Field id={ids.confirmPassword} label="Confirm password" error={errors.confirmPassword}>
        <PasswordInput
          id={ids.confirmPassword}
          name="confirmPassword"
          autoComplete="new-password"
          required
          value={values.confirmPassword}
          onChange={(event) => update("confirmPassword", event.target.value)}
          onBlur={() => blur("confirmPassword")}
          aria-invalid={errors.confirmPassword ? true : undefined}
          aria-describedby={describedBy(ids.confirmPassword, { error: errors.confirmPassword })}
          disabled={busy}
        />
      </Field>

      <fieldset className="flex flex-col gap-3 rounded-lg border border-line bg-surface-muted/60 p-4">
        <legend className="sr-only">Agreements</legend>
        <ConsentCheckbox
          id={ids.confirmAge}
          checked={values.confirmAge}
          onChange={(checked) => update("confirmAge", checked)}
          error={errors.confirmAge}
          disabled={busy}
          label="I confirm I am 18 or older."
        />
        <ConsentCheckbox
          id={ids.acceptTerms}
          checked={values.acceptTerms}
          onChange={(checked) => update("acceptTerms", checked)}
          error={errors.acceptTerms}
          disabled={busy}
          label={
            <>
              I agree to the{" "}
              <Link
                href="/terms"
                target="_blank"
                className="font-semibold text-primary-700 underline underline-offset-2"
              >
                Terms of Use
              </Link>{" "}
              and{" "}
              <Link
                href="/privacy"
                target="_blank"
                className="font-semibold text-primary-700 underline underline-offset-2"
              >
                Privacy Policy
              </Link>
              .
            </>
          }
        />
      </fieldset>

      <Button
        type="submit"
        size="lg"
        fullWidth
        disabled={busy}
        leadingIcon={busy ? <Spinner /> : <UserPlus aria-hidden="true" className="size-4.5" />}
      >
        {busy ? "Creating your account…" : "Create account"}
      </Button>

      <p className="text-center text-body-sm text-ink-muted">
        Already have an account?{" "}
        <Link
          href={next === DEFAULT_AFTER_LOGIN ? "/login" : `/login?next=${encodeURIComponent(next)}`}
          className="font-semibold text-primary-700 underline-offset-2 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}

function SignInHint({ next }: { next: string }) {
  return (
    <>
      {" "}
      <Link
        href={next === DEFAULT_AFTER_LOGIN ? "/login" : `/login?next=${encodeURIComponent(next)}`}
        className="font-semibold underline underline-offset-2"
      >
        Go to sign in
      </Link>
    </>
  );
}

function PasswordRule({ ok, children }: { ok: boolean; children: ReactNode }) {
  const Icon = ok ? Check : Circle;
  return (
    <li className={cn("flex items-center gap-1.5", ok ? "text-success-700" : "text-ink-muted")}>
      <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", !ok && "size-2.5 mx-0.5")} />
      {children}
      <span className="sr-only">{ok ? " — done" : " — not yet"}</span>
    </li>
  );
}

function ConsentCheckbox({
  id,
  checked,
  onChange,
  error,
  disabled,
  label,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  disabled?: boolean;
  label: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Checkbox
        id={id}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled}
        required
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? `${id}-error` : undefined}
        label={label}
      />
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="pl-8 text-caption font-medium text-danger-700"
        >
          {error}
        </p>
      )}
    </div>
  );
}
