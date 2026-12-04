import type { NotificationCategory, NotificationPreferencesView, NotificationType } from "./types";

/**
 * The single list of notifications (Phase 11). Pure data: the server uses it to decide who hears
 * about what and on which channel; the UI uses it for icons and settings.
 *
 * Only events that exist in the product are here. Account, security and verification events
 * belong to the phases that build those features: add them here (and to the database enum) then.
 */

export interface NotificationTypeSpec {
  category: NotificationCategory;
  /** May be copied to email (if the person turned email on). */
  email: boolean;
  /** May be sent as a browser push (to browsers the person turned push on in). */
  push: boolean;
  /**
   * How long an external copy waits before it's sent. If the person reads the notification in the
   * app meanwhile, the copy is skipped — so an active chat doesn't buzz or fill an inbox.
   */
  emailDelayMs: number;
  pushDelayMs: number;
  /**
   * Wording for email and push. Deliberately generic: these show on lock screens and in inboxes,
   * so they never name anyone or quote anything (PRD §8.10).
   */
  generic: { title: string; body: string };
}

const MINUTE = 60_000;

export const NOTIFICATION_CATALOG: Record<NotificationType, NotificationTypeSpec> = {
  MATCH_CREATED: {
    category: "matches",
    email: true,
    push: true,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "You have a new roommate match",
      body: "You both said you're interested. Open the app to see who it is.",
    },
  },
  NEW_MESSAGE: {
    category: "messages",
    email: true,
    push: true,
    // One copy per unread stretch of a conversation (see the service), and only if still unread.
    emailDelayMs: 15 * MINUTE,
    pushDelayMs: 30_000,
    generic: { title: "Someone sent you a message", body: "Open your messages to read it." },
  },
  INQUIRY_RECEIVED: {
    category: "inquiries",
    email: true,
    push: true,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "You received a new inquiry for your listing",
      body: "Open it to see who's asking about your room.",
    },
  },
  INQUIRY_ACCEPTED: {
    category: "inquiries",
    email: true,
    push: true,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your room inquiry was accepted",
      body: "The provider is open to talking further. This isn't a booking or a reservation.",
    },
  },
  INQUIRY_DECLINED: {
    category: "inquiries",
    email: true,
    // Not news to push to a lock screen; it waits in the app (and email, if on).
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your room inquiry was declined",
      body: "You can keep looking at other rooms.",
    },
  },
  INQUIRY_WITHDRAWN: {
    category: "inquiries",
    email: false,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "An inquiry about your listing was withdrawn",
      body: "The member is no longer asking about the room.",
    },
  },
  INQUIRY_CLOSED: {
    category: "inquiries",
    email: false,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: { title: "Your room inquiry was closed", body: "You can look at other rooms." },
  },
  LISTING_APPROVED: {
    category: "listings",
    email: true,
    push: true,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your listing has been approved",
      body: "It's now live and members can find it.",
    },
  },
  LISTING_REJECTED: {
    category: "listings",
    email: true,
    push: true,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your listing needs changes",
      body: "See what to change before you submit it again.",
    },
  },
};

export const NOTIFICATION_TYPES = Object.keys(NOTIFICATION_CATALOG) as NotificationType[];

export const categoryOf = (type: NotificationType) => NOTIFICATION_CATALOG[type].category;

/** Settings rows, in display order. */
export const NOTIFICATION_CATEGORIES: {
  key: NotificationCategory;
  label: string;
  description: string;
}[] = [
  {
    key: "matches",
    label: "New roommate matches",
    description: "When you and someone else are both interested.",
  },
  {
    key: "messages",
    label: "Messages",
    description: "When a match sends you a message. Your unread count in Messages always shows.",
  },
  {
    key: "inquiries",
    label: "Room inquiries",
    description: "Inquiries about your listings, and replies to the ones you sent.",
  },
  {
    key: "listings",
    label: "Listing status",
    description: "When a listing is approved or needs changes.",
  },
];

/**
 * Defaults for anyone who hasn't changed a setting (no row stored): every topic on in the app,
 * email off. Email is opt-in because addresses aren't verified yet (Phase 12); push is per browser
 * and only ever on after the person turns it on there.
 */
export const DEFAULT_PREFERENCES: NotificationPreferencesView = {
  matches: true,
  messages: true,
  inquiries: true,
  listings: true,
  email: false,
};

/** Page size for the notification list. */
export const NOTIFICATION_LIMITS = { pageSize: 20, pageMax: 50 } as const;
