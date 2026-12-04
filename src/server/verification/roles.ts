import "server-only";
import type { UserRole } from "@/generated/prisma/client";
import { getDb } from "@/server/db";

/**
 * Staff roles (Phase 12, D152). There is no admin console yet (Phase 15), so roles are granted
 * outside the app: `scripts/dev-grant-role.mjs` locally, a reviewed SQL change in production.
 * Every reviewer action is checked here on the server and written to the audit trail.
 */
export async function hasRole(userId: string, role: UserRole): Promise<boolean> {
  const grant = await getDb().userRoleGrant.findUnique({
    where: { userId_role: { userId, role } },
    select: { userId: true, user: { select: { status: true } } },
  });
  // A suspended or deactivated account keeps no staff powers.
  return grant !== null && grant.user.status === "ACTIVE";
}

export const isVerificationReviewer = (userId: string) => hasRole(userId, "VERIFICATION_REVIEWER");
