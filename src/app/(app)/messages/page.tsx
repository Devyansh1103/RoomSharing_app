import type { Metadata } from "next";
import { NoConversationSelected } from "@/features/messages/conversation-view";

export const metadata: Metadata = { title: "Messages" };

export default function Page() {
  return <NoConversationSelected />;
}
