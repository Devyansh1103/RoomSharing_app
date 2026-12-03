import type { Metadata } from "next";
import { ErrorState } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";
import { SentInquiriesView } from "@/features/inquiries/inquiry-lists";
import { listSentInquiries } from "@/server/inquiries/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Sent inquiries" };

export default async function Page() {
  const userId = await requirePageUserId();
  // Same service as GET /api/inquiries/sent.
  const result = await listSentInquiries(userId);
  if (!result.ok) {
    return (
      <PageContainer>
        <ErrorState
          className="mt-6"
          description="Your inquiries couldn't be loaded. Reload the page."
        />
      </PageContainer>
    );
  }
  return (
    <SentInquiriesView
      // The view keeps the list in state; fresh server data must start it afresh.
      key={[
        ...result.page.inquiries.map((i) => `${i.id}:${i.status}`),
        result.page.nextCursor,
      ].join(",")}
      initial={result.page}
    />
  );
}
