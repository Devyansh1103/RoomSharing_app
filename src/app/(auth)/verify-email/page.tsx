import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard, AuthFormSkeleton } from "@/features/auth/auth-card";
import { VerifyEmail } from "@/features/verification/verify-email";

export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false },
  // The link carries a one-time token: never send it to another site as a referrer.
  referrer: "no-referrer",
};

/**
 * Public page the confirmation email links to. It never confirms on load (email scanners open
 * links): the person presses "Confirm", which posts the token to the API.
 */
export default function Page({ searchParams }: PageProps<"/verify-email">) {
  return (
    <AuthCard title="Confirm your email" description="One step to confirm this address is yours.">
      <Suspense fallback={<AuthFormSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/verify-email">, "searchParams">) {
  const { token } = await searchParams;
  const value = Array.isArray(token) ? token[0] : token;
  return <VerifyEmail token={value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null} />;
}
