import "server-only";
import type { PublicUser } from "@/lib/auth/types";

/**
 * The columns that may be read for a public user representation. Queries that feed API
 * responses or client state select exactly these, so the password hash is never loaded.
 */
export const userPublicSelect = {
  id: true,
  fullName: true,
  email: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
} as const;

export interface PublicUserRow {
  id: string;
  fullName: string;
  email: string;
  status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

/** Explicit field-by-field mapping (a DTO), not a spread, so new columns never leak. */
export function toPublicUser(row: PublicUserRow): PublicUser {
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    emailVerified: row.emailVerifiedAt !== null,
    accountStatus: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}
