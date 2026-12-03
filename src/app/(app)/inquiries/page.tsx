import { redirect } from "next/navigation";

/** /inquiries → the sent list (the most common view); Received is one tab away. */
export default function Page() {
  redirect("/inquiries/sent");
}
