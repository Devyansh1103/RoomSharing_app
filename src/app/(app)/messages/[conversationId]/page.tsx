import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { demoConversations, findDemoConversation } from "@/data/demo";
import { ConversationView } from "@/features/messages/conversation-view";

export const metadata: Metadata = { title: "Conversation" };

/* Sample conversations are known at build time, so each one is prerendered. */
export function generateStaticParams() {
  return demoConversations.map((conversation) => ({ conversationId: conversation.id }));
}

export default async function Page({ params }: PageProps<"/messages/[conversationId]">) {
  const { conversationId } = await params;
  if (!findDemoConversation(conversationId)) notFound();
  return <ConversationView conversationId={conversationId} />;
}
