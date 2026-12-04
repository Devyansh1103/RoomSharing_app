import type {
  NotificationCategory,
  NotificationPreferencesView,
  NotificationTopic,
  NotificationType,
} from "./types";

/**
 * The single list of notifications (Phase 11). Pure data: the server uses it to decide who hears
 * about what and on which channel; the UI uses it for icons and settings.
 *
 * Only events that exist in the product are here. Phase 12 added verification: account notices
 * (category "account", always on) and listing review results (category "listings").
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
  // Phase 12. The person just did it themselves, so it's kept in their history, already read.
  EMAIL_VERIFIED: {
    category: "account",
    email: false,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: { title: "Your email address is confirmed", body: "Thanks for confirming it." },
  },
  PHONE_VERIFIED: {
    category: "account",
    email: false,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: { title: "Your phone number is confirmed", body: "It stays private to you." },
  },
  IDENTITY_VERIFIED: {
    category: "account",
    email: true,
    push: true,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your identity check is complete",
      body: "Your profile now shows that your identity was verified.",
    },
  },
  IDENTITY_NOT_VERIFIED: {
    category: "account",
    email: true,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your identity check wasn't completed",
      body: "Open your verification settings to see what you can do next.",
    },
  },
  IDENTITY_EXPIRED: {
    category: "account",
    email: true,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your identity check has expired",
      body: "You can check again whenever you like.",
    },
  },
  LISTING_VERIFICATION_SUBMITTED: {
    category: "listings",
    email: false,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "We received your listing review request",
      body: "We'll let you know when it's been reviewed.",
    },
  },
  LISTING_VERIFIED: {
    category: "listings",
    email: true,
    push: true,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your listing has been reviewed",
      body: "It now shows that it was reviewed.",
    },
  },
  LISTING_VERIFICATION_DECLINED: {
    category: "listings",
    email: true,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your listing review wasn't approved",
      body: "See the reviewer's note, then ask again when you're ready.",
    },
  },
  LISTING_VERIFICATION_EXPIRED: {
    category: "listings",
    email: true,
    push: false,
    emailDelayMs: 0,
    pushDelayMs: 0,
    generic: {
      title: "Your listing review has ended",
      body: "Ask for a new review whenever you're ready.",
    },
  },
};

export const NOTIFICATION_TYPES = Object.keys(NOTIFICATION_CATALOG) as NotificationType[];

export const categoryOf = (type: NotificationType) => NOTIFICATION_CATALOG[type].category;

/** Whether the person hears about this type at all: its topic is on ("account" always is). */
export function topicEnabled(prefs: NotificationPreferencesView, type: NotificationType): boolean {
  const category = categoryOf(type);
  return category === "account" ? true : prefs[category];
}

/** Settings rows, in display order. */
export const NOTIFICATION_CATEGORIES: {
  key: NotificationTopic;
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
    description: "When a listing is approved or needs changes, and listing review results.",
  },
];

/**
 * Defaults for anyone who hasn't changed a setting (no row stored): every topic on in the app,
 * email off. Email is opt-in, and only once the address is confirmed (Phase 12); push is per
 * browser and only ever on after the person turns it on there.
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
