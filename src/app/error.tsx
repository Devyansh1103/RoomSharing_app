"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/feedback/states";
import { Button, ButtonLink } from "@/components/ui/button";

/**
 * Catches errors from layouts below the root, notably the (app) layout's session gate
 * when the database is unreachable. Shows no internal details.
 */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // No error-reporting service yet; the error object holds no credentials or PII.
    console.error(error);
  }, [error]);

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-xl px-4 py-16 outline-none">
      <ErrorState
        title="We couldn't load this page"
        description="Our servers may be busy or briefly unavailable. Please try again in a moment."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => retry()}>Try again</Button>
            <ButtonLink href="/" variant="secondary">
              Go to the home page
            </ButtonLink>
          </div>
        }
      />
    </main>
  );
}
