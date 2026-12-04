"use client";

import {
  ArrowRight,
  BadgeCheck,
  ClipboardCheck,
  Fingerprint,
  Mail,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, describedBy } from "@/components/ui/field";
import { Input } from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";
import { getJson, postJson, type ApiFailure } from "@/features/auth/api-client";
import { FormAlert } from "@/features/auth/form-alert";
import { Spinner } from "@/features/auth/spinner";
import { useSession } from "@/features/auth/session-provider";
import { formatDate, formatDayAndTime } from "@/lib/format";
import { verificationMeta } from "@/lib/labels";
import {
  CONSENT_VERSIONS,
  IDENTITY_CONSENT,
  VERIFICATION_LIMITS,
} from "@/lib/verification/catalog";
import type {
  EmailCheckView,
  IdentityCheckView,
  PhoneCheckView,
  VerificationOverview,
} from "@/lib/verification/types";
import { CheckStatusBadge, ConsentDialog, ConsentPoints } from "./shared";

/**
 * The verification page (Phase 12): each check on its own, in plain words, with what it means
 * and doesn't. Everything shown here is the person's own; statuses come from the server, and no
 * button here can mark anything verified.
 */
export function VerificationCenter({
  initial,
  returnedFromIdentity,
}: {
  initial: VerificationOverview;
  returnedFromIdentity: boolean;
}) {
  const [overview, setOverview] = useState(initial);
  return (
    <PageContainer width="narrow">
      <ButtonLink href="/settings" variant="ghost" size="sm" className="-ml-3 mb-2">
        Settings
      </ButtonLink>
      <PageHeader
        title="Verification"
        description="Optional checks that help other members trust who they're talking to. Each one is separate, and a badge shows only which check you completed — never your details."
      />
      <p className="mt-4 rounded-lg bg-surface-muted p-3 text-caption text-ink-muted">
        Verification describes one specific check. It never guarantees anyone&apos;s safety, honesty
        or a room&apos;s condition — so keep using your own judgement when you meet people.
      </p>
      <div className="mt-6 space-y-5">
        <EmailCard
          check={overview.email}
          onChange={(email) => setOverview((o) => ({ ...o, email }))}
        />
        <PhoneCard
          check={overview.phone}
          onChange={(phone) => setOverview((o) => ({ ...o, phone }))}
        />
        <IdentityCard
          check={overview.identity}
          returned={returnedFromIdentity}
          onChange={(identity) => setOverview((o) => ({ ...o, identity }))}
        />
        <ListingsCard listings={overview.listings} />
        {overview.reviewer && (
          <Card className="p-5 sm:p-6">
            <h2 className="text-subheading font-semibold text-ink">Listing review queue</h2>
            <p className="mt-1 text-body-sm text-ink-muted">
              You can review listings that members asked us to check.
            </p>
            <ButtonLink
              href="/settings/verification/review"
              variant="secondary"
              size="sm"
              className="mt-3"
              trailingIcon={<ArrowRight aria-hidden="true" className="size-4" />}
            >
              Open the review queue
            </ButtonLink>
          </Card>
        )}
      </div>
    </PageContainer>
  );
}

function CheckCard({
  icon: Icon,
  title,
  status,
  children,
  id,
}: {
  icon: LucideIcon;
  title: string;
  status: ReactNode;
  children: ReactNode;
  id: string;
}) {
  return (
    <Card className="p-5 sm:p-6" role="region" aria-labelledby={`${id}-title`} id={id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id={`${id}-title`} className="flex items-center gap-2 text-subheading font-semibold">
          <Icon aria-hidden="true" className="size-5 text-primary-700" />
          {title}
        </h2>
        {status}
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </Card>
  );
}

function Meaning({ type }: { type: keyof typeof verificationMeta }) {
  const meta = verificationMeta[type];
  return (
    <p className="text-caption text-ink-muted">
      <span className="font-semibold text-ink">“{meta.label}”</span> means: {meta.meaning}{" "}
      {meta.limitation}
    </p>
  );
}

const errorText = (failure: ApiFailure) => failure.message;

/* ─────────────────────────────── Email ─────────────────────────────── */

function EmailCard({
  check,
  onChange,
}: {
  check: EmailCheckView;
  onChange: (check: EmailCheckView) => void;
}) {
  const { user } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ email: EmailCheckView }>("/api/verification/email/request");
    setBusy(false);
    if (!result.ok) {
      setError(errorText(result));
      return;
    }
    onChange(result.data.email);
    toast({ tone: "success", title: "Email sent", description: "Check your inbox for the link." });
  };

  return (
    <CheckCard
      id="email"
      icon={Mail}
      title="Email address"
      status={<CheckStatusBadge status={check.status} />}
    >
      {check.status === "VERIFIED" ? (
        <p className="text-body-sm text-ink">
          <BadgeCheck aria-hidden="true" className="mr-1 inline size-4 text-success-700" />
          Confirmed
          {check.verifiedAt ? ` on ${formatDate(check.verifiedAt.slice(0, 10), true)}` : ""}. Your
          address stays private.
        </p>
      ) : (
        <>
          <p className="text-body-sm text-ink-muted">
            We&apos;ll send a link to <span className="font-medium text-ink">{user.email}</span>.
            Open it and press “Confirm”. The link works once, for 24 hours.
            {check.status === "PENDING" && " A link is on its way — sending a new one replaces it."}
          </p>
          {!check.available ? (
            <p className="rounded-lg bg-surface-muted p-3 text-caption text-ink-muted">
              We can&apos;t send emails yet, so email confirmation isn&apos;t available. Nothing
              else is affected.
            </p>
          ) : (
            <Button
              variant={check.status === "PENDING" ? "secondary" : "primary"}
              size="sm"
              onClick={() => void send()}
              disabled={busy}
              leadingIcon={busy ? <Spinner /> : undefined}
            >
              {check.status === "PENDING" ? "Send a new link" : "Send confirmation email"}
            </Button>
          )}
        </>
      )}
      {error && <FormAlert tone="error">{error}</FormAlert>}
      <Meaning type="email" />
    </CheckCard>
  );
}

/* ─────────────────────────────── Phone ─────────────────────────────── */

function useSecondsUntil(iso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000)) : 0;
}

function PhoneCard({
  check,
  onChange,
}: {
  check: PhoneCheckView;
  onChange: (check: PhoneCheckView) => void;
}) {
  const toast = useToast();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<null | "send" | "confirm" | "cancel">(null);
  const [error, setError] = useState<{ field?: "phone" | "code"; message: string } | null>(null);
  const resendIn = useSecondsUntil(check.resendAvailableAt);
  const pending = check.status === "PENDING" && check.codeExpiresAt !== null;

  const run = async <T,>(
    kind: "send" | "confirm" | "cancel",
    url: string,
    body: unknown,
    field?: "phone" | "code",
  ) => {
    setBusy(kind);
    setError(null);
    const result = await postJson<{ phone: PhoneCheckView }>(url, body);
    setBusy(null);
    if (!result.ok) {
      setError({ field, message: result.fieldErrors?.[field ?? ""] ?? result.message });
      // A code that stopped working changes the state: show it.
      if (
        ["CODE_EXPIRED", "CODE_INVALID", "PHONE_IN_USE", "NO_CODE_PENDING"].includes(result.code)
      ) {
        const fresh = await getJson<VerificationOverview>("/api/verification/me");
        if (fresh.ok) onChange(fresh.data.phone);
      }
      return null as T | null;
    }
    onChange(result.data.phone);
    return result.data as T;
  };

  if (!check.available && check.status !== "VERIFIED") {
    return (
      <CheckCard
        id="phone"
        icon={Smartphone}
        title="Phone number"
        status={<CheckStatusBadge status="NOT_STARTED" />}
      >
        <p className="rounded-lg bg-surface-muted p-3 text-caption text-ink-muted">
          We can&apos;t send text messages yet, so phone verification isn&apos;t available.
          You&apos;ll be able to add a number here once it is.
        </p>
        <Meaning type="phone" />
      </CheckCard>
    );
  }

  return (
    <CheckCard
      id="phone"
      icon={Smartphone}
      title="Phone number"
      status={<CheckStatusBadge status={check.status} />}
    >
      {check.status === "VERIFIED" ? (
        <>
          <p className="text-body-sm text-ink">
            <BadgeCheck aria-hidden="true" className="mr-1 inline size-4 text-success-700" />
            {check.maskedNumber} confirmed
            {check.verifiedAt ? ` on ${formatDate(check.verifiedAt.slice(0, 10), true)}` : ""}. Only
            you see the number.
          </p>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy !== null}
            onClick={async () => {
              if (await run("cancel", "/api/verification/phone/cancel", {})) {
                toast({ tone: "success", title: "Phone number removed" });
              }
            }}
          >
            Remove this number
          </Button>
        </>
      ) : pending ? (
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run("confirm", "/api/verification/phone/confirm", { code }, "code")) {
              setCode("");
              toast({ tone: "success", title: "Phone number confirmed" });
            }
          }}
        >
          <p className="text-body-sm text-ink-muted">
            We sent a {VERIFICATION_LIMITS.phoneCodeLength}-digit code to{" "}
            <span className="font-medium text-ink">{check.maskedNumber}</span>. It works for 10
            minutes
            {check.codeExpiresAt ? ` (until ${formatDayAndTime(check.codeExpiresAt)})` : ""}.
          </p>
          <Field
            id="phone-code"
            label="Code"
            error={error?.field === "code" ? error.message : undefined}
            helper={
              check.attemptsLeft !== null &&
              check.attemptsLeft < VERIFICATION_LIMITS.phoneMaxAttempts
                ? `${check.attemptsLeft} ${check.attemptsLeft === 1 ? "try" : "tries"} left`
                : undefined
            }
          >
            <Input
              id="phone-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={VERIFICATION_LIMITS.phoneCodeLength}
              pattern="[0-9]*"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              aria-invalid={error?.field === "code" || undefined}
              aria-describedby={describedBy("phone-code", {
                error: error?.field === "code",
                helper: check.attemptsLeft !== null,
              })}
              className="max-w-40 tracking-[0.3em]"
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={busy !== null || code.length !== VERIFICATION_LIMITS.phoneCodeLength}
              leadingIcon={busy === "confirm" ? <Spinner /> : undefined}
            >
              Confirm
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => void run("cancel", "/api/verification/phone/cancel", {})}
            >
              Cancel
            </Button>
          </div>
          <p className="text-caption text-ink-muted">
            Didn&apos;t get it? You can ask for a new code{" "}
            {resendIn > 0 ? `in ${resendIn} s` : "now"} by entering your number again below.
          </p>
        </form>
      ) : null}

      {check.status !== "VERIFIED" && (
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run("send", "/api/verification/phone/request", { phone }, "phone")) {
              toast({ tone: "success", title: "Code sent" });
            }
          }}
        >
          {!pending && (
            <p className="text-body-sm text-ink-muted">
              {check.status === "FAILED" && check.reason === "number-in-use"
                ? "That number is already confirmed on another account. You can use a different one."
                : check.status === "FAILED"
                  ? "Too many wrong codes. You can ask for a new one."
                  : check.status === "EXPIRED"
                    ? "The code expired. You can ask for a new one."
                    : "We'll text a one-time code to your mobile number. Your number is never shown to other members."}
            </p>
          )}
          <Field
            id="phone-number"
            label={pending ? "Send a new code to" : "Indian mobile number"}
            error={error?.field === "phone" ? error.message : undefined}
          >
            <Input
              id="phone-number"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="98765 43210"
              value={phone}
              maxLength={20}
              onChange={(event) => setPhone(event.target.value)}
              aria-invalid={error?.field === "phone" || undefined}
              aria-describedby={describedBy("phone-number", { error: error?.field === "phone" })}
              className="max-w-60"
            />
          </Field>
          <Button
            type="submit"
            variant={pending ? "secondary" : "primary"}
            size="sm"
            disabled={busy !== null || phone.trim().length < 10 || (pending && resendIn > 0)}
            leadingIcon={busy === "send" ? <Spinner /> : undefined}
          >
            {pending ? "Send a new code" : "Send code"}
          </Button>
        </form>
      )}
      {error && !error.field && <FormAlert tone="error">{error.message}</FormAlert>}
      <Meaning type="phone" />
    </CheckCard>
  );
}

/* ─────────────────────────────── Identity ─────────────────────────────── */

function IdentityCard({
  check,
  returned,
  onChange,
}: {
  check: IdentityCheckView;
  returned: boolean;
  onChange: (check: IdentityCheckView) => void;
}) {
  const toast = useToast();
  const [consentOpen, setConsentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  // Back from the provider: ask the server (which asks the provider) for the status.
  useEffect(() => {
    if (!returned) return;
    window.history.replaceState(null, "", "/settings/verification");
    void getJson<{ identity: IdentityCheckView }>("/api/verification/identity/status").then(
      (result) => {
        if (result.ok) onChange(result.data.identity);
      },
    );
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned]);

  const start = async () => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ redirectUrl: string }>("/api/verification/identity/start", {
      consent: true,
      consentVersion: CONSENT_VERSIONS.IDENTITY,
    });
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    // To the provider's own page. The result comes back to us from the provider, not from here.
    window.location.assign(result.data.redirectUrl);
  };

  const cancel = async () => {
    setBusy(true);
    setError(null);
    const result = await postJson<{ identity: IdentityCheckView }>(
      "/api/verification/identity/cancel",
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onChange(result.data.identity);
    toast({ tone: "success", title: check.status === "VERIFIED" ? "Withdrawn" : "Cancelled" });
  };

  const inProgress = check.status === "PENDING" || check.status === "IN_REVIEW";
  return (
    <CheckCard
      id="identity"
      icon={Fingerprint}
      title="Identity"
      status={
        <CheckStatusBadge status={check.available || inProgress ? check.status : "NOT_STARTED"} />
      }
    >
      {check.status === "VERIFIED" ? (
        <>
          <p className="text-body-sm text-ink">
            <BadgeCheck aria-hidden="true" className="mr-1 inline size-4 text-success-700" />
            Verified
            {check.verifiedAt ? ` on ${formatDate(check.verifiedAt.slice(0, 10), true)}` : ""}
            {check.expiresAt
              ? `, valid until ${formatDate(check.expiresAt.slice(0, 10), true)}`
              : ""}
            . Members see “Identity verified” and the date — nothing else.
          </p>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void cancel()}>
            Withdraw and remove the badge
          </Button>
        </>
      ) : inProgress ? (
        <>
          <p className="text-body-sm text-ink-muted">
            {check.status === "IN_REVIEW"
              ? "The provider is checking what you sent. We'll let you know the result."
              : "You've started a check with the provider. If you didn't finish, you can start again."}
          </p>
          <div className="flex flex-wrap gap-2">
            {check.status === "PENDING" && check.available && (
              <Button size="sm" disabled={busy} onClick={() => setConsentOpen(true)}>
                Continue with the provider
              </Button>
            )}
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void cancel()}>
              Cancel this check
            </Button>
          </div>
        </>
      ) : !check.available ? (
        <>
          <p className="rounded-lg bg-surface-muted p-3 text-caption text-ink-muted">
            Identity checks aren&apos;t available yet. When they are, an approved verification
            provider will run them — we&apos;ll never ask you to upload ID documents here or send
            them in chat.
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDetails((v) => !v)}
            aria-expanded={showDetails}
          >
            {showDetails ? "Hide what it will involve" : "What will it involve?"}
          </Button>
          {showDetails && <ConsentPoints consent={IDENTITY_CONSENT} />}
        </>
      ) : (
        <>
          <p className="text-body-sm text-ink-muted">
            {check.status === "REJECTED" || check.status === "FAILED"
              ? "Your last check wasn't completed. This happens for many ordinary reasons, like a blurry photo. You can try again."
              : check.status === "EXPIRED"
                ? "Your identity check has expired. You can check again."
                : "An approved verification provider checks your identity document. We only receive the result."}
          </p>
          <Button size="sm" disabled={busy} onClick={() => setConsentOpen(true)}>
            {check.status === "NOT_STARTED" || check.status === "CANCELLED"
              ? "Check my identity"
              : "Try again"}
          </Button>
        </>
      )}
      {error && <FormAlert tone="error">{error}</FormAlert>}
      <Meaning type="identity" />
      <ConsentDialog
        open={consentOpen}
        consent={IDENTITY_CONSENT}
        busy={busy}
        error={error}
        onClose={() => setConsentOpen(false)}
        onAgree={() => void start()}
      />
    </CheckCard>
  );
}

/* ─────────────────────────────── Listings ─────────────────────────────── */

function ListingsCard({ listings }: { listings: VerificationOverview["listings"] }) {
  return (
    <CheckCard id="listings" icon={ClipboardCheck} title="Listing reviews" status={null}>
      <p className="text-body-sm text-ink-muted">
        If you list a room, you can ask us to review a live listing. It&apos;s separate from the
        checks above and is about the listing, not you.
      </p>
      {listings.length === 0 ? (
        <p className="text-caption text-ink-muted">You don&apos;t have any listings.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {listings.map((listing) => (
            <li
              key={listing.listingId}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
            >
              <a
                href={`/listings/${listing.listingId}`}
                className="min-w-0 truncate text-body-sm font-medium text-primary-700 underline-offset-2 hover:underline"
              >
                {listing.listingTitle?.trim() || "Untitled draft"}
              </a>
              <CheckStatusBadge status={listing.status} />
            </li>
          ))}
        </ul>
      )}
      <Meaning type="property" />
    </CheckCard>
  );
}
