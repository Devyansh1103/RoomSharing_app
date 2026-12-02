import { LoadingState } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";

export default function Loading() {
  return (
    <PageContainer>
      <LoadingState label="Loading page" />
    </PageContainer>
  );
}
