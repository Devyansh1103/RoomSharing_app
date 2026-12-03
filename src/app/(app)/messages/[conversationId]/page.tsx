import type { Metadata } from "next";
import { ConversationUnavailable, ConversationView } from "@/features/messages/conversation-view";
import { getConversation, listMessages } from "@/server/messaging/service";
import { requirePageUserId } from "@/server/profile/page-data";

export const metadata: Metadata = { title: "Conversation" };

export default async function Page({ params }: PageProps<"/messages/[conversationId]">) {
  const userId = await requirePageUserId();
  const { conversationId } = await params;
  // Same services as GET /api/conversations/:id and its messages: anyone but the two
  // participants gets "not available", exactly as for an id that doesn't exist.
  const conversation = await getConversation(userId, conversationId);
  if (!conversation) return <ConversationUnavailable />;
  const page = await listMessages(userId, conversation.id);
  if (!page.ok) return <ConversationUnavailable />;
  // The layout stays mounted between conversations: the key gives each one fresh state.
  return (
    <ConversationView key={conversation.id} conversation={conversation} initialPage={page.page} />
  );
}
