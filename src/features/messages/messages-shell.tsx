"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";
import { DemoNotice } from "@/components/feedback/preview-notices";
import { EmptyState } from "@/components/feedback/states";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { demoConversations, findDemoRoommate } from "@/data/demo";
import { useDemoSession } from "@/features/demo-session/demo-session";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";

/**
 * Two panes from md up (list + conversation). Below md only one pane shows at a time:
 * /messages shows the list, /messages/[id] shows the conversation with a back link.
 */
export function MessagesShell({ children }: { children: ReactNode }) {
  const selectedId = useSelectedLayoutSegment();

  return (
    <div className="flex h-app-view md:h-dvh">
      <section
        aria-labelledby="messages-heading"
        className={cn(
          "w-full shrink-0 flex-col border-r border-line bg-surface md:flex md:w-72 lg:w-80",
          selectedId ? "hidden" : "flex",
        )}
      >
        <div className="border-b border-line px-4 pt-5 pb-4">
          <h1 id="messages-heading" className="font-display text-title font-semibold text-ink">
            Messages
          </h1>
          <DemoNotice className="mt-3">These conversations are fictional examples.</DemoNotice>
        </div>
        <ConversationList selectedId={selectedId} />
      </section>
      <div className={cn("min-w-0 flex-1 flex-col", selectedId ? "flex" : "hidden md:flex")}>
        {children}
      </div>
    </div>
  );
}

function ConversationList({ selectedId }: { selectedId: string | null }) {
  const { persona, draftMessages } = useDemoSession();

  if (persona === "new") {
    return (
      <div className="p-4">
        <EmptyState
          icon={<MessageCircle />}
          title="No conversations yet"
          description="When you match with someone, you can message them here."
          action={<ButtonLink href="/discover/roommates">Discover roommates</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <nav aria-label="Conversations" className="min-h-0 flex-1 overflow-y-auto">
      <ul className="py-2">
        {demoConversations.map((conversation) => {
          const person = findDemoRoommate(conversation.participantId);
          if (!person) return null;
          const messages = [...conversation.messages, ...(draftMessages[conversation.id] ?? [])];
          const last = messages.at(-1);
          const active = selectedId === conversation.id;
          return (
            <li key={conversation.id} className="px-2">
              <Link
                href={`/messages/${conversation.id}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-3 transition-colors",
                  active ? "bg-primary-50" : "hover:bg-surface-muted",
                )}
              >
                <Avatar name={person.displayName} tone={person.portraitTone} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span
                      className={cn(
                        "truncate text-body-sm text-ink",
                        conversation.unreadCount > 0 ? "font-bold" : "font-semibold",
                      )}
                    >
                      {person.displayName}
                    </span>
                    {last && (
                      <span className="shrink-0 text-micro text-ink-muted">
                        {last.id.startsWith("draft") ? "Now" : formatDate(last.sentAt.slice(0, 10))}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "truncate text-caption",
                        conversation.unreadCount > 0 ? "font-semibold text-ink" : "text-ink-muted",
                      )}
                    >
                      {last
                        ? `${last.senderId === "me" ? "You: " : ""}${last.body}`
                        : "New match — say hello"}
                    </span>
                    {conversation.unreadCount > 0 && (
                      <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-coral-600 px-1 text-micro font-bold text-ink-inverse">
                        {conversation.unreadCount}
                        <span className="sr-only"> unread</span>
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
