import type { Metadata } from "next";
import { VerificationCenter } from "@/features/verification/verification-center";
import { requirePageUserId } from "@/server/profile/page-data";
import { getVerificationOverview } from "@/server/verification/overview";

export const metadata: Metadata = { title: "Verification" };

export default async function Page({ searchParams }: PageProps<"/settings/verification">) {
  const userId = await requirePageUserId();
  // Same as GET /api/verification/me: only the signed-in person's own checks.
  const [overview, params] = await Promise.all([getVerificationOverview(userId), searchParams]);
  return (
    <VerificationCenter
      initial={overview}
      // Back from an identity provider: the page asks the server for the latest status.
      returnedFromIdentity={params.identity === "returned"}
    />
  );
}
