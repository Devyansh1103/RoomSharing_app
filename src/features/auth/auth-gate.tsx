import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { loginPathFor } from "@/lib/auth/redirect";
import { REQUESTED_PATH_HEADER } from "@/lib/auth/routes";
import { getCurrentUser } from "@/server/auth/current-user";
import { getProfileSummary } from "@/server/profile/service";
import { SessionProvider } from "./session-provider";

/**
 * Server-side gate for every signed-in page (wraps the (app) layout content).
 *
 * The proxy has already redirected visitors with no cookie. Here the session is checked
 * against the database; nothing inside renders unless it is valid. Must sit inside a
 * <Suspense> boundary because it reads the request (Cache Components).
 */
export async function AuthGate({ children }: { children: ReactNode }) {
  const result = await getCurrentUser();
  if (result.status !== "authenticated") {
    const requested = (await headers()).get(REQUESTED_PATH_HEADER) ?? "/home";
    redirect(loginPathFor(requested, result.reason === "missing" ? undefined : "expired"));
  }
  const profile = await getProfileSummary(result.user.id);
  return (
    <SessionProvider initialUser={result.user} initialProfile={profile}>
      {children}
    </SessionProvider>
  );
}
