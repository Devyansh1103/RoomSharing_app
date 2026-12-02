import { Compass } from "lucide-react";
import { EmptyState } from "@/components/feedback/states";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center p-6">
      <h1 className="sr-only">Page not found</h1>
      <EmptyState
        size="page"
        headingLevel="h2"
        icon={<Compass />}
        title="We couldn't find that page"
        description="The link may be broken, or the page may have moved."
        action={
          <>
            <ButtonLink href="/" variant="secondary">
              Go to the start page
            </ButtonLink>
            <ButtonLink href="/home">Open the app preview</ButtonLink>
          </>
        }
      />
    </main>
  );
}
