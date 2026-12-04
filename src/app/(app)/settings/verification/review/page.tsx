import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewQueue } from "@/features/verification/review-queue";
import { requirePageUserId } from "@/server/profile/page-data";
import { listReviewQueue } from "@/server/verification/review";
import { isVerificationReviewer } from "@/server/verification/roles";

export const metadata: Metadata = { title: "Listing review queue", robots: { index: false } };

/** Reviewers only (VERIFICATION_REVIEWER); everyone else gets "not found". */
export default async function Page() {
  const userId = await requirePageUserId();
  if (!(await isVerificationReviewer(userId))) notFound();
  return <ReviewQueue initial={await listReviewQueue(userId)} />;
}
