import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard, AuthFormSkeleton } from "@/features/auth/auth-card";
import { LoginForm } from "@/features/auth/login-form";
import { redirectIfSignedIn } from "@/features/auth/redirect-if-signed-in";
import { safeNextPath } from "@/lib/auth/redirect";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false },
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard title="Welcome back" description="Sign in to pick up where you left off.">
      <Suspense fallback={<AuthFormSkeleton />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = safeNextPath(first(params.next));
  await redirectIfSignedIn(next);
  const reason = first(params.reason);
  return (
    <LoginForm
      next={next}
      reason={reason === "expired" || reason === "signed-out" ? reason : undefined}
    />
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
