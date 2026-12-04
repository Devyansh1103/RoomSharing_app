import type { Metadata } from "next";
import { OpenNotification } from "@/features/notifications/open-notification";

export const metadata: Metadata = { title: "Opening notification" };

export default async function Page({ params }: PageProps<"/notifications/[notificationId]">) {
  const { notificationId } = await params;
  // Marking it read is a POST from the browser (a page load never changes anything); the API
  // checks it is the viewer's and returns where it leads.
  return <OpenNotification key={notificationId} notificationId={notificationId} />;
}
