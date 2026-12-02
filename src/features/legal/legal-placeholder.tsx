import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { brand } from "@/config/brand";

/**
 * Placeholder for legal documents. The real Terms and Privacy Policy need legal review
 * (PRD §8.1, TRD §9) and are not written yet. Sign-up records the accepted version as
 * TERMS_VERSION ("draft-…") so consent can be re-collected when the final text ships.
 */
export function LegalPlaceholder({ title }: { title: string }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-content items-center px-4 sm:px-6 lg:px-10">
        <Link href="/" className="rounded-md" aria-label={`${brand.name} home`}>
          <Logo />
        </Link>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-2xl px-4 pt-6 pb-16 outline-none sm:px-6"
      >
        <h1 className="font-display text-title font-semibold text-ink">{title}</h1>
        <div className="mt-4 rounded-lg border border-warning-200 bg-warning-50 p-4 text-body-sm text-warning-700">
          <p className="font-semibold">Draft — not yet published.</p>
          <p className="mt-1">
            This document is being prepared and will be reviewed by legal counsel before{" "}
            {brand.name} launches publicly. When the final version is published, you&apos;ll be
            asked to review and accept it.
          </p>
        </div>
        <p className="mt-8">
          <Link
            href="/signup"
            className="text-label font-semibold text-primary-700 underline underline-offset-2"
          >
            Back to sign up
          </Link>
        </p>
      </main>
    </div>
  );
}
