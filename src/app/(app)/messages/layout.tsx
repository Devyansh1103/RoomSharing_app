import { MessagesShell } from "@/features/messages/messages-shell";

export default function MessagesLayout({ children }: LayoutProps<"/messages">) {
  return <MessagesShell>{children}</MessagesShell>;
}
