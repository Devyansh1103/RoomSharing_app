import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/current-user";

/**
 * The signed-in user's id for Server Component pages. The (app) layout's AuthGate has
 * already validated the session in this request (React cache dedupes the lookup); this is
 * a second, local guarantee for pages that load private data.
 */
export async function requirePageUserId(): Promise<string> {
  const result = await getCurrentUser();
  if (result.status !== "authenticated") redirect("/login");
  return result.user.id;
}
