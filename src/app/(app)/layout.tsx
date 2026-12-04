import { Suspense } from "react";
import { LoadingState } from "@/components/feedback/states";
import {
  MobileBottomNav,
  MobileTopBar,
  NavigationFallback,
  SideNavigation,
} from "@/components/layout/app-navigation";
import { PageContainer } from "@/components/layout/page";
import { ToastProvider } from "@/components/ui/toast";
import { AuthGate } from "@/features/auth/auth-gate";
import { DemoSessionProvider } from "@/features/demo-session/demo-session";
import { RealtimeProvider } from "@/features/messages/realtime-provider";
import { NotificationToasts } from "@/features/notifications/notification-toasts";

/**
 * Signed-in application shell.
 * < md: sticky top bar + fixed bottom bar · md–lg: icon rail · lg+: full sidebar.
 *
 * Phase 2: everything below is behind <AuthGate>, which validates the session on the
 * server (database check) before any of it renders. The static shell contains only the
 * neutral fallback, so no signed-in UI is ever prerendered or shown to signed-out visitors.
 *
 * Phase 10: <RealtimeProvider> opens the signed-in user's live event stream (messages, read
 * receipts, typing) once for the whole app, after the session check.
 *
 * Phase 11: the same stream carries notifications; <NotificationToasts> pops up new ones.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <Suspense fallback={<AppShellFallback />}>
        <AuthGate>
          <DemoSessionProvider>
            <RealtimeProvider>
              <Suspense fallback={null}>
                <NotificationToasts />
              </Suspense>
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
            </RealtimeProvider>
          </DemoSessionProvider>
        </AuthGate>
      </Suspense>
    </ToastProvider>
  );
}

function AppShellFallback() {
  return (
    <div className="min-h-dvh md:flex">
      <NavigationFallback variant="side" />
      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-30 h-14 border-b border-line bg-surface md:hidden" />
        <main id="main" tabIndex={-1} className="outline-none">
          <PageContainer>
            <LoadingState label="Checking your session" />
          </PageContainer>
        </main>
      </div>
      <NavigationFallback variant="bottom" />
    </div>
  );
}
