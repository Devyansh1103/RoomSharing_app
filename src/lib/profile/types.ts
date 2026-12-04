import type { HousingSummary } from "@/lib/housing/types";
import type { VerificationCheck } from "@/types/domain";
import type {
  InterestCategoryValue,
  OccupationCategoryValue,
  ProfileVisibilityValue,
  PromptKey,
} from "./catalog";

/**
 * Response shapes (decision D32). Three deliberately separate types, so a field added to
 * one never leaks into another:
 *   - OwnerProfile:   the signed-in person's own profile (GET /api/profile/me)
 *   - PublicProfile:  what another signed-in member sees (GET /api/profiles/:id)
 *   - ProfilePreview: the owner's view of their PublicProfile, plus who can see it
 * None of them contains the email, account id, account status or session data.
 */

export interface InterestOption {
  slug: string;
  label: string;
  category: InterestCategoryValue;
}

export interface PromptAnswer {
  key: PromptKey;
  question: string;
  answer: string;
}

export type PhotoModeration = "PENDING" | "APPROVED" | "REJECTED";

export interface OwnerPhoto {
  id: string;
  url: string;
  width: number;
  height: number;
  /** Only APPROVED photos are shown to other members (decision D34). */
  moderationStatus: PhotoModeration;
}

export interface CompletionItem {
  id: "basics" | "bio" | "interests" | "photo" | "prompts" | "lifestyle" | "housing";
  label: string;
  done: boolean;
}

export interface ProfileCompletionResult {
  items: CompletionItem[];
  done: number;
  total: number;
  percent: number;
}

export interface OwnerProfile {
  id: string;
  displayName: string;
  occupationCategory: OccupationCategoryValue;
  occupationTitle: string | null;
  bio: string | null;
  prompts: PromptAnswer[];
  interests: InterestOption[];
  photo: OwnerPhoto | null;
  visibility: ProfileVisibilityValue;
  /** Send back on PATCH; a mismatch means the profile changed elsewhere (409). */
  version: number;
  completion: ProfileCompletionResult;
  /** Whether lifestyle answers have been saved (Phase 4). */
  hasLifestyle: boolean;
  /** Tags of lifestyle answers marked "On my profile" (shown only while Discoverable). */
  sharedLifestyleTags: string[];
  /** Whether housing preferences have been saved (Phase 5). */
  hasHousing: boolean;
  /** Housing fields marked "On my profile" (shown only while Discoverable). */
  sharedHousing: HousingSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPhoto {
  url: string;
  width: number;
  height: number;
}

export interface PublicProfile {
  /** Profile id (not the account id). */
  id: string;
  displayName: string;
  occupationCategory: OccupationCategoryValue;
  /** Omitted (null) when the owner chose Limited visibility. */
  occupationTitle: string | null;
  bio: string | null;
  prompts: PromptAnswer[];
  interests: InterestOption[];
  photo: PublicPhoto | null;
  /** Lifestyle tags the owner chose to show (empty unless Discoverable). */
  lifestyleTags: string[];
  /** Housing preferences the owner chose to show (null unless Discoverable and shared). */
  housing: HousingSummary | null;
  /** True when the owner shares only the basics (Limited). */
  detailsRestricted: boolean;
  /** Completed checks only (Phase 12): which check, and for identity when. Nothing else. */
  verification: VerificationCheck[];
}

export interface ProfilePreview {
  visibility: ProfileVisibilityValue;
  /** What a signed-in member sees, or null when the profile is Hidden. */
  asSeenByMembers: PublicProfile | null;
  /** Why the photo is or isn't visible to others. */
  photoNotice: "none" | "visible" | "pending-review" | "rejected";
}

/** Minimal profile data for app chrome (navigation avatar, Home). */
export interface ProfileSummary {
  displayName: string;
  photoUrl: string | null;
  completion: ProfileCompletionResult;
}
