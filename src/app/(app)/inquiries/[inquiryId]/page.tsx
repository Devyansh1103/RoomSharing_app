import type { Metadata } from "next";
import { InquiryDetailView, InquiryUnavailable } from "@/features/inquiries/inquiry-detail";
import { getInquiry } from "@/server/inquiries/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Inquiry" };

export default async function Page({ params }: PageProps<"/inquiries/[inquiryId]">) {
  const userId = await requirePageUserId();
  const { inquiryId } = await params;
  // Same service as GET /api/inquiries/:inquiryId: anyone but the sender and the listing's
  // owner gets "not available", exactly as for an id that doesn't exist.
  const inquiry = await getInquiry(userId, inquiryId);
  if (!inquiry) return <InquiryUnavailable />;
  return <InquiryDetailView key={`${inquiry.id}:${inquiry.status}`} inquiry={inquiry} />;
}
