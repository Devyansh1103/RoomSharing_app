import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard, AuthFormSkeleton } from "@/features/auth/auth-card";
import { redirectIfSignedIn } from "@/features/auth/redirect-if-signed-in";
import { SignupForm } from "@/features/auth/signup-form";
import { safeNextPath } from "@/lib/auth/redirect";

export const metadata: Metadata = {
  title: "Create your account",
  robots: { index: false },
};

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <AuthCard
      title="Create your account"
      description="It takes a minute. You'll set up your profile and preferences after this."
    >
      <Suspense fallback={<AuthFormSkeleton fields={4} />}>
        <SignupContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function SignupContent({ searchParams }: Pick<PageProps<"/signup">, "searchParams">) {
  const params = await searchParams;
  const raw = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = safeNextPath(raw);
  await redirectIfSignedIn(next);
  return <SignupForm next={next} />;
}
