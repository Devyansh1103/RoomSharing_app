import { Suspense } from "react";
import {
  MobileBottomNav,
  MobileTopBar,
  NavigationFallback,
  SideNavigation,
} from "@/components/layout/app-navigation";
import { ToastProvider } from "@/components/ui/toast";
import { DemoSessionProvider } from "@/features/demo-session/demo-session";

/**
 * Signed-in application shell (no real authentication in Phase 1).
 * < md: sticky top bar + fixed bottom bar · md–lg: icon rail · lg+: full sidebar.
 * Navigation reads the URL, so it sits behind Suspense with static fallbacks.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <DemoSessionProvider>
        <div className="min-h-dvh md:flex">
          <Suspense fallback={<NavigationFallback variant="side" />}>
            <SideNavigation />
          </Suspense>
          <div className="min-w-0 flex-1">
            <MobileTopBar />
            <main id="main" tabIndex={-1} className="pb-[var(--chrome-bottom)] outline-none">
              {children}
            </main>
          </div>
          <Suspense fallback={<NavigationFallback variant="bottom" />}>
            <MobileBottomNav />
          </Suspense>
        </div>
      </DemoSessionProvider>
    </ToastProvider>
  );
}
