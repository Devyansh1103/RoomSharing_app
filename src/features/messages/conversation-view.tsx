"use client";

import {
  ArrowLeft,
  Ban,
  Flag,
  MessageCircle,
  MoreVertical,
  SendHorizontal,
  ShieldCheck,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { EmptyState } from "@/components/feedback/states";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { demoMatches, findDemoConversation, findDemoRoommate } from "@/data/demo";
import { useDemoSession } from "@/features/demo-session/demo-session";
import { useProfilePreview } from "@/features/roommates/profile-preview";
import { cn } from "@/lib/cn";
import { formatDate, formatDayAndTime, formatTime } from "@/lib/format";
import type { ChatMessage } from "@/types/domain";

export function ConversationView({ conversationId }: { conversationId: string }) {
  const { persona, draftMessages, addDraftMessage } = useDemoSession();
  const toast = useToast();
  const preview = useProfilePreview();
  const [draft, setDraft] = useState("");
  const composerId = useId();
  const endRef = useRef<HTMLDivElement>(null);

  const conversation = findDemoConversation(conversationId);
  const person = conversation ? findDemoRoommate(conversation.participantId) : undefined;
  const match = demoMatches.find((m) => m.id === conversation?.matchId);
  const drafts = draftMessages[conversationId] ?? [];
  const messages: ChatMessage[] = conversation ? [...conversation.messages, ...drafts] : [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  if (!conversation || !person || persona === "new") {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          headingLevel="h2"
          icon={<MessageCircle />}
          title="Conversation not available"
          description="It may belong to the returning-user preview, or it doesn't exist."
          action={
            <ButtonLink href="/messages" variant="secondary">
              Back to messages
            </ButtonLink>
          }
        />
      </div>
    );
  }

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    const body = draft.trim();
    if (!body) return;
    addDraftMessage(conversationId, body);
    setDraft("");
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
  };

  const laterPhase = (feature: string) => () =>
    toast({
      title: `${feature} isn't available yet`,
      description: "Safety tools arrive with real messaging.",
    });

  const firstName = person.displayName.split(" ")[0];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <h1 className="sr-only md:hidden">Conversation with {person.displayName}</h1>
      <header className="flex items-center gap-2 border-b border-line bg-surface px-2 py-2 sm:px-4">
        <Link
          href="/messages"
          aria-label="Back to all messages"
          className="inline-flex size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted md:hidden"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        <Avatar name={person.displayName} tone={person.portraitTone} size="md" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-body font-semibold text-ink">{person.displayName}</h2>
          <p className="truncate text-caption text-ink-muted">
            {match ? `Matched ${formatDate(match.matchedOn)}` : "Match"} · {person.occupation.title}
          </p>
        </div>
        <span className="hidden sm:inline-flex">
          <Button variant="ghost" size="sm" onClick={() => preview.open(person)}>
            View profile
          </Button>
        </span>
        <DropdownMenu
          label="Conversation options"
          items={[
            { label: "View profile", onSelect: () => preview.open(person) },
            { kind: "separator" },
            {
              label: "Unmatch",
              icon: <UserX />,
              hint: "Later phase",
              disabled: true,
              onSelect: laterPhase("Unmatching"),
            },
            {
              label: "Report",
              icon: <Flag />,
              hint: "Later phase",
              disabled: true,
              onSelect: laterPhase("Reporting"),
            },
            {
              label: "Block",
              icon: <Ban />,
              hint: "Later phase",
              disabled: true,
              tone: "danger",
              onSelect: laterPhase("Blocking"),
            },
          ]}
          trigger={({ ref, ...props }) => (
            <button
              ref={ref}
              type="button"
              aria-label="Conversation options"
              className="inline-flex size-11 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted"
              {...props}
            >
              <MoreVertical aria-hidden="true" className="size-5" />
            </button>
          )}
        />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
        <p className="mx-auto mb-5 flex max-w-md items-start gap-2 rounded-lg border border-sage-200 bg-sage-50 px-3 py-2 text-caption text-sage-700">
          <ShieldCheck aria-hidden="true" className="mt-px size-4 shrink-0" />
          Meet in a public place first and tell someone you trust. Don&apos;t share ID documents or
          payment details here.
        </p>

        {messages.length === 0 ? (
          <div className="mx-auto max-w-sm py-8 text-center">
            <p className="text-subheading font-semibold text-ink">You and {firstName} matched</p>
            <p className="mt-1 text-body-sm text-ink-muted">
              Not sure how to start? Something you share is a good opener:
            </p>
            <ul className="mt-4 flex flex-wrap justify-center gap-2">
              {person.compatibility.highlights.map((highlight) => (
                <li key={highlight}>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft(`Hi ${firstName}! I noticed: ${highlight.toLowerCase()}. `)
                    }
                    className="rounded-full border border-line-strong bg-surface px-3 py-1.5 text-caption font-medium text-ink hover:bg-surface-muted"
                  >
                    {highlight}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol
            aria-label={`Messages with ${person.displayName}`}
            className="mx-auto flex max-w-2xl flex-col gap-1.5"
          >
            {messages.map((message, index) => {
              const mine = message.senderId === "me";
              const isDraft = message.id.startsWith("draft");
              const previous = messages[index - 1];
              const newDay =
                !previous || previous.sentAt.slice(0, 10) !== message.sentAt.slice(0, 10);
              return (
                <li key={message.id} className="flex flex-col">
                  {newDay && !isDraft && (
                    <span className="my-3 self-center rounded-full bg-surface-muted px-3 py-0.5 text-micro font-medium text-ink-muted">
                      {formatDate(message.sentAt.slice(0, 10))}
                    </span>
                  )}
                  <div
                    className={cn(
                      "max-w-[85%] rounded-2xl px-3.5 py-2 text-body-sm sm:max-w-[70%]",
                      mine ? "self-end rounded-br-md" : "self-start rounded-bl-md",
                      isDraft
                        ? "border border-dashed border-primary-300 bg-primary-50 text-primary-900"
                        : mine
                          ? "bg-primary-600 text-ink-inverse"
                          : "border border-line bg-surface text-ink",
                    )}
                  >
                    <span className="sr-only">{mine ? "You" : person.displayName}: </span>
                    <span className="break-words whitespace-pre-wrap">{message.body}</span>
                  </div>
                  <span
                    className={cn(
                      "mt-0.5 px-1 text-micro text-ink-muted",
                      mine ? "self-end" : "self-start",
                    )}
                  >
                    {isDraft ? (
                      "Not sent — preview only"
                    ) : (
                      <time dateTime={message.sentAt} title={formatDayAndTime(message.sentAt)}>
                        {formatTime(message.sentAt)}
                      </time>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={send}
        className="flex items-end gap-2 border-t border-line bg-surface px-3 py-3 sm:px-4"
      >
        <label htmlFor={composerId} className="sr-only">
          Message {person.displayName}
        </label>
        <textarea
          id={composerId}
          rows={1}
          value={draft}
          maxLength={1000}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onComposerKeyDown}
          placeholder={`Message ${firstName}…`}
          className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-body-sm text-ink placeholder:text-ink-subtle [field-sizing:content] focus-visible:border-primary-600"
        />
        <IconButton
          type="submit"
          label="Send (preview — not delivered)"
          icon={<SendHorizontal />}
          variant="primary"
          disabled={draft.trim().length === 0}
        />
      </form>
      {preview.modal}
    </div>
  );
}

export function NoConversationSelected() {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <EmptyState
        size="page"
        headingLevel="h2"
        icon={<MessageCircle />}
        title="Choose a conversation"
        description="Pick someone from the list to read and reply. Only people you've matched with appear here."
      />
    </div>
  );
}
