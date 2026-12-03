"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { ChatMessage, Id } from "@/types/domain";

/*
 * In-memory UI state for the Phase 1 preview.
 *
 * This is NOT a data layer and must not be extended into one. It only lets the remaining
 * sample-data previews (home suggestions, matches, messages) respond to clicks so the design
 * can be evaluated. Everything resets on reload and nothing leaves the browser.
 * Phase 7 removed like/pass from here: discovery decisions and saved rooms on the discovery
 * pages use the real API. What's left goes as the later phases replace those previews.
 */

/** Lets reviewers see first-run empty states without editing sample data. */
export type PreviewPersona = "returning" | "new";

interface DemoSessionValue {
  persona: PreviewPersona;
  setPersona: (persona: PreviewPersona) => void;
  savedListingIds: ReadonlySet<Id>;
  toggleSavedListing: (listingId: Id) => boolean;
  previewedInquiryIds: ReadonlySet<Id>;
  markInquiryPreviewed: (listingId: Id) => void;
  draftMessages: Record<Id, ChatMessage[]>;
  addDraftMessage: (conversationId: Id, body: string) => void;
}

const DemoSessionContext = createContext<DemoSessionValue | null>(null);

export function DemoSessionProvider({ children }: { children: ReactNode }) {
  const [persona, setPersona] = useState<PreviewPersona>("returning");
  const [savedListingIds, setSaved] = useState<ReadonlySet<Id>>(() => new Set(["ls-oldmill-3bhk"]));
  const [previewedInquiryIds, setPreviewedInquiries] = useState<ReadonlySet<Id>>(() => new Set());
  const [draftMessages, setDraftMessages] = useState<Record<Id, ChatMessage[]>>({});

  const toggleSavedListing = useCallback(
    (listingId: Id) => {
      const willSave = !savedListingIds.has(listingId);
      setSaved((current) => {
        const next = new Set(current);
        if (next.has(listingId)) next.delete(listingId);
        else next.add(listingId);
        return next;
      });
      return willSave;
    },
    [savedListingIds],
  );

  const markInquiryPreviewed = useCallback((listingId: Id) => {
    setPreviewedInquiries((current) => new Set(current).add(listingId));
  }, []);

  const addDraftMessage = useCallback((conversationId: Id, body: string) => {
    setDraftMessages((current) => {
      const existing = current[conversationId] ?? [];
      const message: ChatMessage = {
        id: `draft-${existing.length + 1}`,
        senderId: "me",
        body,
        sentAt: new Date().toISOString(),
      };
      return { ...current, [conversationId]: [...existing, message] };
    });
  }, []);

  const value = useMemo(
    () => ({
      persona,
      setPersona,
      savedListingIds,
      toggleSavedListing,
      previewedInquiryIds,
      markInquiryPreviewed,
      draftMessages,
      addDraftMessage,
    }),
    [
      persona,
      savedListingIds,
      toggleSavedListing,
      previewedInquiryIds,
      markInquiryPreviewed,
      draftMessages,
      addDraftMessage,
    ],
  );

  return <DemoSessionContext.Provider value={value}>{children}</DemoSessionContext.Provider>;
}

export function useDemoSession(): DemoSessionValue {
  const context = useContext(DemoSessionContext);
  if (!context) throw new Error("useDemoSession must be used inside <DemoSessionProvider>.");
  return context;
}
