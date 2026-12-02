"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";
import { Button } from "@/components/ui/button";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Phase 1 has no error-reporting service; log locally only (no PII is involved).
    console.error(error);
  }, [error]);

  return (
    <PageContainer>
      <ErrorState
        description="This page couldn't be shown. Try again, or go back to Home."
        action={<Button onClick={() => retry()}>Try again</Button>}
      />
    </PageContainer>
  );
}
