import "server-only";
import type { VerificationOverview } from "@/lib/verification/types";
import { emailCheckView } from "./email";
import { identityCheckView } from "./identity";
import { phoneCheckView } from "./phone";
import { listingCheckViews } from "./property";
import { isVerificationReviewer } from "./roles";

/** Everything the verification page shows the signed-in person about their own checks. */
export async function getVerificationOverview(
  userId: string,
  now = new Date(),
): Promise<VerificationOverview> {
  const [email, phone, identity, listings, reviewer] = await Promise.all([
    emailCheckView(userId, now),
    phoneCheckView(userId, now),
    identityCheckView(userId, now),
    listingCheckViews(userId, now),
    isVerificationReviewer(userId),
  ]);
  return { email, phone, identity, listings, reviewer };
}
