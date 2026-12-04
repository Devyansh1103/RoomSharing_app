import "server-only";

/**
 * Fixed-window rate limiter kept in process memory.
 *
 * Known limitation (documented in docs/phase-2/security.md): counters are per server
 * process and reset on restart. With more than one instance, move this to Redis
 * (TRD §2 lists Redis for throttling) behind the same interface.
 *
 * Lockouts are always temporary (one window). Nothing here locks an account permanently.
 */
export interface RateLimitRule {
  /** Maximum hits allowed within one window. */
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Seconds until the window resets (for the Retry-After header). */
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_KEYS = 50_000;

export class FixedWindowLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(private readonly rule: RateLimitRule) {}

  private bucket(key: string, now: number): Bucket {
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.rule.windowMs };
      this.buckets.set(key, bucket);
      if (this.buckets.size > MAX_KEYS) this.sweep(now);
    }
    return bucket;
  }

  private result(bucket: Bucket, now: number): RateLimitResult {
    return {
      allowed: bucket.count < this.rule.limit,
      remaining: Math.max(0, this.rule.limit - bucket.count),
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  /** Is the key currently allowed? Does not count a hit. */
  check(key: string, now = Date.now()): RateLimitResult {
    return this.result(this.bucket(key, now), now);
  }

  /** Counts one hit and reports whether it was within the limit. */
  hit(key: string, now = Date.now()): RateLimitResult {
    const bucket = this.bucket(key, now);
    const before = this.result(bucket, now);
    if (before.allowed) bucket.count += 1;
    return { ...this.result(bucket, now), allowed: before.allowed };
  }

  reset(key: string) {
    this.buckets.delete(key);
  }

  clear() {
    this.buckets.clear();
  }

  private sweep(now: number) {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
    // Still too many live keys (e.g. a flood of distinct IPs): drop the oldest.
    while (this.buckets.size > MAX_KEYS) {
      const oldest = this.buckets.keys().next().value;
      if (oldest === undefined) break;
      this.buckets.delete(oldest);
    }
  }
}

const ONE_MINUTE = 60 * 1000;
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

/** Rules (Proposed, decision D22). Tuned for humans; adjust from real traffic later. */
export const limiters = {
  /** Failed logins per account (email). Stops targeted guessing even across many IPs. */
  loginFailuresPerEmail: new FixedWindowLimiter({ limit: 5, windowMs: FIFTEEN_MINUTES }),
  /** All login attempts per client IP. Stops one client spraying many accounts. */
  loginAttemptsPerIp: new FixedWindowLimiter({ limit: 30, windowMs: FIFTEEN_MINUTES }),
  /** Account creations per client IP. */
  registrationsPerIp: new FixedWindowLimiter({ limit: 10, windowMs: ONE_HOUR }),
  /** Profile photo uploads per user (TRD §9: rate-limit uploads). */
  photoUploadsPerUser: new FixedWindowLimiter({ limit: 20, windowMs: ONE_HOUR }),
  /** New listings per user (Phase 6): stops scripted duplicate listings. */
  listingCreatesPerUser: new FixedWindowLimiter({ limit: 10, windowMs: ONE_HOUR }),
  /** Listing photo uploads per user (Phase 6). */
  listingPhotoUploadsPerUser: new FixedWindowLimiter({ limit: 60, windowMs: ONE_HOUR }),
  /** Submissions for review per user (Phase 6): protects the future moderation queue. */
  listingSubmissionsPerUser: new FixedWindowLimiter({ limit: 10, windowMs: ONE_HOUR }),
  /** Discovery feed and detail reads per user (Phase 7): slows bulk scraping of profiles. */
  discoveryReadsPerUser: new FixedWindowLimiter({ limit: 600, windowMs: ONE_HOUR }),
  /** Like / pass / undo / reset per user (Phase 7): stops scripted mass-liking. */
  roommateActionsPerUser: new FixedWindowLimiter({ limit: 300, windowMs: ONE_HOUR }),
  /** Match list, detail and compatibility reads per user (Phase 8). */
  matchReadsPerUser: new FixedWindowLimiter({ limit: 600, windowMs: ONE_HOUR }),
  /** Unmatches per user (Phase 8). */
  unmatchesPerUser: new FixedWindowLimiter({ limit: 30, windowMs: ONE_HOUR }),
  /** Save / unsave listing per user (Phase 7). */
  savedListingChangesPerUser: new FixedWindowLimiter({ limit: 300, windowMs: ONE_HOUR }),
  /** Phase 9: sending listing inquiries (there is also a daily cap counted in the database). */
  inquiryCreatesPerUser: new FixedWindowLimiter({ limit: 10, windowMs: ONE_HOUR }),
  /** Phase 9: accept, decline, withdraw, close and mark viewed. */
  inquiryActionsPerUser: new FixedWindowLimiter({ limit: 200, windowMs: ONE_HOUR }),
  /** Phase 9: reading sent and received inquiries. */
  inquiryReadsPerUser: new FixedWindowLimiter({ limit: 600, windowMs: ONE_HOUR }),
  /** Phase 10: messages sent per user — a burst limit and an hourly one (stops scripted spam). */
  messageSendsPerMinute: new FixedWindowLimiter({ limit: 30, windowMs: ONE_MINUTE }),
  messageSendsPerHour: new FixedWindowLimiter({ limit: 500, windowMs: ONE_HOUR }),
  /** Phase 10: opening conversations from a match. */
  conversationStartsPerUser: new FixedWindowLimiter({ limit: 60, windowMs: ONE_HOUR }),
  /** Phase 10: conversation list, detail and history reads. */
  conversationReadsPerUser: new FixedWindowLimiter({ limit: 1200, windowMs: ONE_HOUR }),
  /** Phase 10: read receipts and typing signals (cheap, but must not flood the other person). */
  messagingSignalsPerUser: new FixedWindowLimiter({ limit: 120, windowMs: ONE_MINUTE }),
  /** Phase 10: realtime stream connections opened per user (reconnect storms, scripted clients). */
  realtimeConnectsPerUser: new FixedWindowLimiter({ limit: 60, windowMs: FIFTEEN_MINUTES }),
  /** Phase 11: notification list, unread count, settings and push-status reads. */
  notificationReadsPerUser: new FixedWindowLimiter({ limit: 1200, windowMs: ONE_HOUR }),
  /** Phase 11: marking read, mark all read and settings changes. */
  notificationWritesPerUser: new FixedWindowLimiter({ limit: 300, windowMs: ONE_HOUR }),
  /** Phase 11: registering or removing push browsers. */
  pushSubscriptionChangesPerUser: new FixedWindowLimiter({ limit: 30, windowMs: ONE_HOUR }),
  /** Phase 12: verification status reads (the verification page and listing cards). */
  verificationReadsPerUser: new FixedWindowLimiter({ limit: 600, windowMs: ONE_HOUR }),
  /** Phase 12: verification emails requested per user (each one is a real email). */
  emailVerificationRequestsPerUser: new FixedWindowLimiter({ limit: 5, windowMs: ONE_HOUR }),
  /** Phase 12: confirming email links per client IP (links are unguessable; this slows probing). */
  emailVerificationConfirmsPerIp: new FixedWindowLimiter({ limit: 30, windowMs: FIFTEEN_MINUTES }),
  /** Phase 12: phone codes requested per user (each one is a real SMS; also a daily cap per number). */
  phoneCodeRequestsPerUser: new FixedWindowLimiter({ limit: 5, windowMs: ONE_HOUR }),
  /** Phase 12: phone code guesses per user, across codes (each code also allows only 5). */
  phoneCodeChecksPerUser: new FixedWindowLimiter({ limit: 20, windowMs: ONE_HOUR }),
  /** Phase 12: identity checks started or cancelled per user. */
  identityActionsPerUser: new FixedWindowLimiter({ limit: 10, windowMs: 24 * ONE_HOUR }),
  /** Phase 12: listing review requests and cancellations per user. */
  listingVerificationActionsPerUser: new FixedWindowLimiter({ limit: 20, windowMs: ONE_HOUR }),
  /** Phase 12: reviewer queue reads and decisions per reviewer. */
  reviewerActionsPerUser: new FixedWindowLimiter({ limit: 300, windowMs: ONE_HOUR }),
  /** Phase 12: provider webhooks per client IP (signatures are checked first; this caps floods). */
  verificationWebhooksPerIp: new FixedWindowLimiter({ limit: 600, windowMs: ONE_MINUTE }),
};

export function resetAllLimitersForTests() {
  for (const limiter of Object.values(limiters)) limiter.clear();
}
