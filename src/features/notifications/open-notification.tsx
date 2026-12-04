"use client";

import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { PageContainer } from "@/components/layout/page";
import { Button, ButtonLink } from "@/components/ui/button";
import { postJson } from "@/features/auth/api-client";
import { Spinner } from "@/features/auth/spinner";
import { useRealtime } from "@/features/messages/realtime-provider";
import { isSafeAppPath } from "@/lib/notifications/copy";
import type { NotificationItem } from "@/lib/notifications/types";

type State =
  | { phase: "opening" }
  | { phase: "gone"; notification: NotificationItem }
  | { phase: "not-found" }
  | { phase: "error"; message: string };

/**
 * /notifications/:id — where a pop-up, a push notification or an email link lands. Marks the
 * notification read (the server checks it is the viewer's) and goes on to the page the server
 * says it points at. The destination is never taken from the link itself, and is checked again
 * here before navigating.
 */
export function OpenNotification({ notificationId }: { notificationId: string }) {
  const router = useRouter();
  const { setNotificationsUnread } = useRealtime();
  const [state, setState] = useState<State>({ phase: "opening" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void postJson<{ notification: NotificationItem; unread: number }>(
      `/api/notifications/${encodeURIComponent(notificationId)}/read`,
    ).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setState(
          result.status === 404
            ? { phase: "not-found" }
            : { phase: "error", message: result.message },
        );
        return;
      }
      setNotificationsUnread(result.data.unread);
      const href = result.data.notification.href;
      if (href && isSafeAppPath(href)) router.replace(href);
      else setState({ phase: "gone", notification: result.data.notification });
    });
    return () => {
      cancelled = true;
    };
  }, [notificationId, attempt, router, setNotificationsUnread]);

  return (
    <PageContainer width="narrow">
      {state.phase === "opening" && (
        <div role="status" className="flex items-center justify-center gap-3 py-16 text-ink-muted">
          <Spinner />
          <span className="text-body-sm">Opening your notification…</span>
        </div>
      )}
      {state.phase === "gone" && (
        <EmptyState
          className="mt-8"
          icon={<Bell />}
          title={state.notification.title}
          description={`${state.notification.body} There's nothing more to open for this notification.`}
          action={<ButtonLink href="/notifications">All notifications</ButtonLink>}
        />
      )}
      {state.phase === "not-found" && (
        <EmptyState
          className="mt-8"
          icon={<Bell />}
          title="This notification isn't available"
          description="It may have been removed, or it belongs to a different account. If you use more than one account, check you're signed in to the right one."
          action={<ButtonLink href="/notifications">All notifications</ButtonLink>}
        />
      )}
      {state.phase === "error" && (
        <ErrorState
          className="mt-8"
          title="We couldn't open this notification"
          description={state.message}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setState({ phase: "opening" });
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Button>
          }
        />
      )}
    </PageContainer>
  );
}
