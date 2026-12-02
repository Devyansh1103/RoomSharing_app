/* SYNTHETIC SAMPLE DATA — fictional matches, inquiries and conversations. See ./helpers.ts. */
import type { Conversation, ListingInquiry, Match } from "@/types/domain";

/** Mutual roommate matches ("You both want to connect"). */
export const demoMatches: Match[] = [
  {
    id: "mt-tara",
    profileId: "rm-tara",
    matchedOn: "2026-12-01",
    status: "new",
    conversationId: "cv-tara",
  },
  {
    id: "mt-zoya",
    profileId: "rm-zoya",
    matchedOn: "2026-11-29",
    status: "chatting",
    conversationId: "cv-zoya",
  },
  {
    id: "mt-kabir",
    profileId: "rm-kabir",
    matchedOn: "2026-11-26",
    status: "chatting",
    conversationId: "cv-kabir",
  },
];

/** Room inquiries — a separate workflow from mutual matches (KB §11). */
export const demoInquiries: ListingInquiry[] = [
  { id: "iq-1", listingId: "ls-oldmill-3bhk", status: "responded", sentOn: "2026-11-27" },
  { id: "iq-2", listingId: "ls-lakeview-studio", status: "sent", sentOn: "2026-11-30" },
];

export const demoConversations: Conversation[] = [
  {
    id: "cv-zoya",
    matchId: "mt-zoya",
    participantId: "rm-zoya",
    unreadCount: 2,
    messages: [
      {
        id: "m1",
        senderId: "rm-zoya",
        body: "Hi! Saw we matched. The room in my flat opens up on the 20th — are you still looking around Lakeview?",
        sentAt: "2026-11-29T12:10:00Z",
      },
      {
        id: "m2",
        senderId: "me",
        body: "Hi Zoya! Yes, Lakeview is top of my list. How do you feel about someone who cooks a lot?",
        sentAt: "2026-11-29T12:32:00Z",
      },
      {
        id: "m3",
        senderId: "rm-zoya",
        body: "Love that, honestly. Fair warning — Biscuit the cat will try to supervise.",
        sentAt: "2026-11-30T04:05:00Z",
      },
      {
        id: "m4",
        senderId: "rm-zoya",
        body: "Happy to do a video call first, and then meet at the café on the corner if that works.",
        sentAt: "2026-11-30T04:06:00Z",
      },
    ],
  },
  {
    id: "cv-kabir",
    matchId: "mt-kabir",
    participantId: "rm-kabir",
    unreadCount: 0,
    messages: [
      {
        id: "m1",
        senderId: "me",
        body: "Hey Kabir, looks like we both want Banyan Park. Have you seen any 2BHKs you liked?",
        sentAt: "2026-11-26T14:00:00Z",
      },
      {
        id: "m2",
        senderId: "rm-kabir",
        body: "A couple! One near the market seemed promising. Want to compare notes this weekend?",
        sentAt: "2026-11-26T15:20:00Z",
      },
      {
        id: "m3",
        senderId: "me",
        body: "Sounds good — Saturday afternoon works for me.",
        sentAt: "2026-11-26T15:41:00Z",
      },
    ],
  },
  {
    id: "cv-tara",
    matchId: "mt-tara",
    participantId: "rm-tara",
    unreadCount: 0,
    messages: [],
  },
];

export function findDemoConversation(id: string): Conversation | undefined {
  return demoConversations.find((conversation) => conversation.id === id);
}
