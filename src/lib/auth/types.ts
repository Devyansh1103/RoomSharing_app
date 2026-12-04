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

/** Error envelope returned by every API endpoint. */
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
  | "INTERNAL_ERROR"
  // Phase 3: profiles and photos
  | "PROFILE_NOT_FOUND"
  | "PROFILE_EXISTS"
  | "PROFILE_VERSION_CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "INVALID_IMAGE"
  | "NOT_FOUND"
  // Phase 4: lifestyle
  | "LIFESTYLE_NOT_FOUND"
  | "LIFESTYLE_EXISTS"
  | "LIFESTYLE_VERSION_CONFLICT"
  // Phase 5: housing preferences
  | "HOUSING_NOT_FOUND"
  | "HOUSING_EXISTS"
  | "HOUSING_VERSION_CONFLICT"
  // Phase 6: listings
  | "LISTING_NOT_FOUND"
  | "LISTING_VERSION_CONFLICT"
  | "LISTING_LIMIT_REACHED"
  | "LISTING_NOT_EDITABLE"
  | "LISTING_INVALID_TRANSITION"
  | "LISTING_INCOMPLETE"
  | "LISTING_NOT_DELETABLE"
  | "LISTING_REVIEW_ACK_REQUIRED"
  | "PHOTO_LIMIT_REACHED"
  // Phase 7: discovery
  | "CANNOT_ACT_ON_SELF"
  | "CANNOT_SAVE_OWN_LISTING"
  | "SAVED_LIMIT_REACHED"
  // Phase 8 — matches
  | "MATCH_NOT_FOUND"
  | "MATCH_EXISTS"
  // Phase 9: listing inquiries
  | "INQUIRY_NOT_FOUND"
  | "INQUIRY_EXISTS"
  | "INQUIRY_NOT_ALLOWED"
  | "INQUIRY_INVALID_TRANSITION"
  | "INQUIRY_ACTION_FORBIDDEN"
  | "CANNOT_INQUIRE_OWN_LISTING"
  | "PROFILE_HIDDEN"
  // Phase 10: messaging
  | "CONVERSATION_NOT_FOUND"
  | "CONVERSATION_UNAVAILABLE"
  | "MESSAGING_NOT_ALLOWED"
  | "MESSAGE_NOT_FOUND"
  // Phase 11: notifications
  | "NOTIFICATION_NOT_FOUND"
  | "EMAIL_UNAVAILABLE"
  | "PUSH_UNAVAILABLE"
  // Phase 12: verification
  | "EMAIL_ALREADY_VERIFIED"
  | "EMAIL_NOT_VERIFIED"
  | "VERIFICATION_LINK_INVALID"
  | "PHONE_UNAVAILABLE"
  | "PHONE_ALREADY_VERIFIED"
  | "PHONE_IN_USE"
  | "CODE_INVALID"
  | "CODE_EXPIRED"
  | "NO_CODE_PENDING"
  | "RESEND_TOO_SOON"
  | "IDENTITY_UNAVAILABLE"
  | "VERIFICATION_NOT_FOUND"
  | "VERIFICATION_INVALID_TRANSITION"
  | "VERIFICATION_NOT_ELIGIBLE"
  | "FORBIDDEN";
