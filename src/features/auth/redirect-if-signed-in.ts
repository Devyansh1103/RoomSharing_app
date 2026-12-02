import "server-only";
import { redirect, unstable_rethrow } from "next/navigation";
import { getCurrentUser } from "@/server/auth/current-user";
import { log, errorKind } from "@/server/logger";

/**
 * Sign-in and sign-up pages send people who already have a valid session onward,
 * instead of showing the form again. Uses the database check, so an expired cookie
 * never causes a redirect loop between /login and the app.
 * If the database is unreachable the form is still shown; submitting it then reports
 * the outage clearly.
 */
export async function redirectIfSignedIn(next: string) {
  let signedIn = false;
  try {
    signedIn = (await getCurrentUser()).status === "authenticated";
  } catch (error) {
    unstable_rethrow(error);
    log.error("auth.session_check_failed", errorKind(error));
  }
  if (signedIn) redirect(next);
}
