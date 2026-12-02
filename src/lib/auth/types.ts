/**
 * The only user shape that leaves the server (API responses and client state).
 * It never contains the password hash, session data or internal flags.
 */
export interface PublicUser {
  id: string;
  fullName: string;
  /** The signed-in user's own email. Never include it in another user's view. */
  email: string;
  emailVerified: boolean;
  accountStatus: "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
  /** ISO 8601, UTC. */
  createdAt: string;
}

/** Error envelope returned by every /api/auth endpoint. */
export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    fieldErrors?: Record<string, string>;
  };
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "INVALID_JSON"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "FORBIDDEN_ORIGIN"
  | "EMAIL_TAKEN"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_DEACTIVATED"
  | "UNAUTHENTICATED"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";
