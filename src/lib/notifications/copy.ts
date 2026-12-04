import type { NotificationType } from "./types";

/**
 * In-app wording and destinations (Phase 11). Pure, so the rules are unit-tested and the server
 * is the only place that fills them in.
 *
 * In-app text may use a display name or a listing title, because only the signed-in recipient
 * sees it and the server has just checked they may (render.ts). It never includes message text,
 * an inquiry's introduction, a rejection reason or reviewer note, a phone number, or any account
 * or identity detail.
 */

export interface CopyContext {
  /** The other person's display name as the recipient may see it; null when unavailable. */
  name: string | null;
  /** The listing's title as the recipient may see it; null when they can't (or it has none). */
  listingTitle: string | null;
  /** NEW_MESSAGE: how many messages. */
  count: number;
  /** MATCH_CREATED: the match is still active. */
  active: boolean;
}

const quoted = (title: string | null, fallback: string) => (title ? `“${title}”` : fallback);

export function inAppCopy(
  type: NotificationType,
  ctx: CopyContext,
): { title: string; body: string } {
  const { name, listingTitle, count } = ctx;
  switch (type) {
    case "MATCH_CREATED":
      return {
        title: name ? `You matched with ${name}` : "You have a new roommate match",
        body: ctx.active
          ? "You both said you're interested. Say hello when you're ready."
          : "This match has ended.",
      };
    case "NEW_MESSAGE": {
      const many = count > 1;
      return {
        title: name
          ? many
            ? `${count} new messages from ${name}`
            : `New message from ${name}`
          : many
            ? `${count} new messages`
            : "Someone sent you a message",
        body: "Open the conversation to read it.",
      };
    }
    case "INQUIRY_RECEIVED":
      return {
        title: `New inquiry about ${quoted(listingTitle, "your listing")}`,
        body: name ? `${name} asked about your room.` : "A member asked about your room.",
      };
    case "INQUIRY_ACCEPTED":
      return {
        title: `Your inquiry about ${quoted(listingTitle, "a room")} was accepted`,
        body: "The provider is open to talking further. This isn't a booking or a reservation.",
      };
    case "INQUIRY_DECLINED":
      return {
        title: `Your inquiry about ${quoted(listingTitle, "a room")} was declined`,
        body: "You can keep looking at other rooms.",
      };
    case "INQUIRY_WITHDRAWN":
      return {
        title: `An inquiry about ${quoted(listingTitle, "your listing")} was withdrawn`,
        body: name
          ? `${name} is no longer asking about this room.`
          : "The member is no longer asking about this room.",
      };
    case "INQUIRY_CLOSED":
      return {
        title: `Your inquiry about ${quoted(listingTitle, "a room")} was closed`,
        body: "The provider closed it. You can look at other rooms.",
      };
    case "LISTING_APPROVED":
      return {
        title: "Your listing has been approved",
        body: listingTitle
          ? `${quoted(listingTitle, "")} is now live and members can find it.`
          : "It's now live and members can find it.",
      };
    case "LISTING_REJECTED":
      return {
        title: "Your listing needs changes",
        body: listingTitle
          ? `See what to change in ${quoted(listingTitle, "")} before you submit it again.`
          : "See what to change before you submit it again.",
      };
    case "EMAIL_VERIFIED":
      return {
        title: "Your email address is confirmed",
        body: "Members can now see that your email was confirmed. Your address stays private.",
      };
    case "PHONE_VERIFIED":
      return {
        title: "Your phone number is confirmed",
        body: "Members can see that your phone was confirmed. Your number stays private.",
      };
    case "IDENTITY_VERIFIED":
      return {
        title: "Your identity check is complete",
        body: "Your profile now shows “Identity verified” with the date.",
      };
    case "IDENTITY_NOT_VERIFIED":
      return {
        title: "Your identity check wasn't completed",
        body: "Open your verification settings to see what you can do next.",
      };
    case "IDENTITY_EXPIRED":
      return {
        title: "Your identity check has expired",
        body: "The badge has been removed. You can check again whenever you like.",
      };
    case "LISTING_VERIFICATION_SUBMITTED":
      return {
        title: `We received your review request for ${quoted(listingTitle, "your listing")}`,
        body: "We'll let you know when it's been reviewed.",
      };
    case "LISTING_VERIFIED":
      return {
        title: `${listingTitle ? quoted(listingTitle, "") : "Your listing"} has been reviewed`,
        body: "It now shows “Listing reviewed” with the date.",
      };
    case "LISTING_VERIFICATION_DECLINED":
      return {
        title: `The review of ${quoted(listingTitle, "your listing")} wasn't approved`,
        body: "See the reviewer's note, then ask again when you're ready.",
      };
    case "LISTING_VERIFICATION_EXPIRED":
      return {
        title: `The review of ${quoted(listingTitle, "your listing")} has ended`,
        body: "Ask for a new review whenever you're ready.",
      };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The ids a notification points at (as stored). */
export interface NotificationTarget {
  matchId: string | null;
  conversationId: string | null;
  inquiryId: string | null;
  listingId: string | null;
}

/**
 * The app page a notification opens, built only from its own target id (a UUID) and a fixed route
 * per type. Null when the target is missing. Nothing from a request or a stored URL is ever used.
 */
export function destinationFor(type: NotificationType, target: NotificationTarget): string | null {
  const id = (value: string | null) => (value && UUID.test(value) ? value.toLowerCase() : null);
  let path: string | null = null;
  switch (type) {
    case "MATCH_CREATED": {
      const matchId = id(target.matchId);
      path = matchId && `/matches/${matchId}`;
      break;
    }
    case "NEW_MESSAGE": {
      const conversationId = id(target.conversationId);
      path = conversationId && `/messages/${conversationId}`;
      break;
    }
    case "LISTING_APPROVED":
    case "LISTING_REJECTED":
    case "LISTING_VERIFICATION_SUBMITTED":
    case "LISTING_VERIFIED":
    case "LISTING_VERIFICATION_DECLINED":
    case "LISTING_VERIFICATION_EXPIRED": {
      const listingId = id(target.listingId);
      path = listingId && `/listings/${listingId}`;
      break;
    }
    case "EMAIL_VERIFIED":
    case "PHONE_VERIFIED":
    case "IDENTITY_VERIFIED":
    case "IDENTITY_NOT_VERIFIED":
    case "IDENTITY_EXPIRED":
      // About the recipient's own account: no target, a fixed page.
      path = "/settings/verification";
      break;
    default: {
      const inquiryId = id(target.inquiryId);
      path = inquiryId && `/inquiries/${inquiryId}`;
    }
  }
  return path && isSafeAppPath(path) ? path : null;
}

/**
 * A same-site path the app may navigate to: starts with one "/", no scheme, no protocol-relative
 * "//", no backslashes or control characters, no "..". Used for every link a notification opens,
 * on the server, in the browser and in the service worker.
 */
export function isSafeAppPath(path: unknown): path is string {
  if (typeof path !== "string" || path.length === 0 || path.length > 300) return false;
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (/[\\\u0000-\u001f\u007f]/.test(path)) return false;
  if (
    path
      .split(/[?#]/)[0]!
      .split("/")
      .some((part) => part === ".." || part === ".")
  )
    return false;
  return /^\/[A-Za-z0-9\-._~/?=&%#]*$/.test(path);
}
