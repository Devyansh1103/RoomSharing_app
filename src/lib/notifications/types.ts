/**
 * Notifications (Phase 11). Shapes shared by the API, the realtime stream and the UI. No account
 * ids, emails, message text or other private details appear in any of them.
 */

/** Mirrors the database enum. The catalog (./catalog.ts) describes each one. */
export type NotificationType =
  | "MATCH_CREATED"
  | "NEW_MESSAGE"
  | "INQUIRY_RECEIVED"
  | "INQUIRY_ACCEPTED"
  | "INQUIRY_DECLINED"
  | "INQUIRY_WITHDRAWN"
  | "INQUIRY_CLOSED"
  | "LISTING_APPROVED"
  | "LISTING_REJECTED"
  // Phase 12: verification
  | "EMAIL_VERIFIED"
  | "PHONE_VERIFIED"
  | "IDENTITY_VERIFIED"
  | "IDENTITY_NOT_VERIFIED"
  | "IDENTITY_EXPIRED"
  | "LISTING_VERIFICATION_SUBMITTED"
  | "LISTING_VERIFIED"
  | "LISTING_VERIFICATION_DECLINED"
  | "LISTING_VERIFICATION_EXPIRED";

/** What people turn on or off in Settings. */
export type NotificationTopic = "matches" | "messages" | "inquiries" | "listings";

/**
 * Each type belongs to exactly one category: a topic, or "account" — notices about the person's
 * own account and checks (Phase 12), which are always on (like a security notice).
 */
export type NotificationCategory = NotificationTopic | "account";

/** A notification as its recipient sees it. Text and link are built on the server when read. */
export interface NotificationItem {
  id: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  body: string;
  /**
   * Where it leads: an app path built on the server from the notification's own target, never
   * stored or taken from a request. Null when there's nothing left to open (e.g. a match ended).
   */
  href: string | null;
  /** When the latest event it stands for happened. */
  createdAt: string;
  read: boolean;
  /** For NEW_MESSAGE: how many messages it stands for. Otherwise 1. */
  count: number;
  /** The other person, as the recipient may see them; null when there's nobody to show. */
  avatar: { name: string; photoUrl: string | null } | null;
}

export interface NotificationPage {
  notifications: NotificationItem[];
  nextCursor: string | null;
  unread: number;
}

/** The topics a person hears about, and whether email copies are on. */
export interface NotificationPreferencesView {
  matches: boolean;
  messages: boolean;
  inquiries: boolean;
  listings: boolean;
  email: boolean;
}

/** GET /api/notifications/preferences. */
export interface NotificationSettingsView {
  preferences: NotificationPreferencesView;
  email: {
    /** An email provider is configured on this server. */
    available: boolean;
    /** The account's email address is confirmed (Phase 12): needed to turn email on. */
    verified: boolean;
  };
  push: {
    /** Web Push keys are configured on this server. */
    available: boolean;
    /** The server's public VAPID key (safe to share; browsers need it to subscribe). */
    publicKey: string | null;
    /** Browsers this account currently gets push notifications in. */
    devices: number;
  };
}

/**
 * Notification events on the signed-in user's realtime stream (`GET /api/realtime`). Hints only:
 * the database is the source of truth and the UI re-reads it after every reconnect.
 * - "notification": a new one, or an unread "new message" one that now stands for more messages
 *   (same id: replace it and move it to the top).
 * - "notifications-read": some were marked read (in another tab, or by reading a conversation).
 */
export type NotificationRealtimeEvent =
  | { type: "notification"; notification: NotificationItem; unread: number }
  | { type: "notifications-read"; unread: number };
