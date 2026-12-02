import type {
  Amenity,
  CompatibilityFactor,
  Furnishing,
  LifestyleKey,
  ListingStatus,
  OccupationCategory,
  ProviderRole,
  RoomType,
  UserMode,
  VerificationCheckType,
  Visibility,
} from "@/types/domain";

/* Human-readable labels for domain enums. Copy follows the Knowledge Base vocabulary (KB §3, §17). */

export const occupationCategoryLabel: Record<OccupationCategory, string> = {
  student: "Student",
  working_professional: "Working professional",
  relocating: "Relocating",
  other: "Other",
};

export const userModeLabel: Record<UserMode, string> = {
  seeking_room: "Looking for a room",
  seeking_flatmate: "Looking for a flatmate",
  listing_provider: "Listing a room",
};

export const roomTypeLabel: Record<RoomType, string> = {
  private_room: "Private room",
  shared_room: "Shared room",
  entire_flat: "Entire flat",
  studio: "Studio",
};

export const furnishingLabel: Record<Furnishing, string> = {
  furnished: "Furnished",
  semi_furnished: "Semi-furnished",
  unfurnished: "Unfurnished",
};

export const providerRoleLabel: Record<ProviderRole, string> = {
  owner: "Owner",
  authorized_representative: "Authorised representative",
  flatmate: "Current flatmate",
};

export const amenityLabel: Record<Amenity, string> = {
  wifi: "Wi-Fi",
  ac: "Air conditioning",
  washing_machine: "Washing machine",
  kitchen: "Shared kitchen",
  parking: "Parking",
  power_backup: "Power backup",
  housekeeping: "Housekeeping",
  balcony: "Balcony",
  attached_bath: "Attached bathroom",
  lift: "Lift",
};

/** KB §12 listing lifecycle. */
export const listingStatusMeta: Record<ListingStatus, { label: string; description: string }> = {
  draft: { label: "Draft", description: "Not published. Only you can see it." },
  pending_review: {
    label: "Pending review",
    description: "Awaiting moderation before it can appear in discovery.",
  },
  active: { label: "Active", description: "Discoverable and accepting inquiries." },
  paused: { label: "Paused", description: "Temporarily hidden from discovery." },
  rejected: {
    label: "Not approved",
    description: "Not approved for publication. Edit and resubmit, or appeal.",
  },
  archived: { label: "Archived", description: "No longer available." },
};

/** KB §13: badges must disclose exactly which check was completed. */
export const verificationMeta: Record<
  VerificationCheckType,
  { name: string; label: string; meaning: string; limitation: string }
> = {
  email: {
    name: "Email",
    label: "Email verified",
    meaning: "Ownership of the email address was confirmed.",
    limitation: "It does not confirm identity.",
  },
  phone: {
    name: "Phone number",
    label: "Phone verified",
    meaning: "The phone number was confirmed with a one-time code.",
    limitation: "It does not confirm identity.",
  },
  identity: {
    name: "Identity",
    label: "ID checked",
    meaning: "A verification provider returned a successful result for its stated checks.",
    limitation: "It cannot guarantee someone's behaviour or safety.",
  },
  property: {
    name: "Listing review",
    label: "Listing reviewed",
    meaning: "A defined listing review was completed.",
    limitation: "It is not proof of ownership or legal title.",
  },
};

export const visibilityLabel: Record<Visibility, string> = {
  discovery: "Shown in discovery",
  matches: "Matches only",
  private: "Private",
};

export const compatibilityFactorLabel: Record<CompatibilityFactor, string> = {
  budget: "Budget",
  location: "Location",
  lifestyle: "Lifestyle",
  interests: "Interests",
  accommodation: "Accommodation",
  timing: "Move-in timing",
};

export const lifestyleKeyLabel: Record<LifestyleKey, string> = {
  sleep: "Sleep schedule",
  cleanliness: "Cleanliness",
  noise: "Noise",
  guests: "Guests",
  smoking: "Smoking",
  alcohol: "Alcohol",
  food: "Food",
  cooking: "Cooking",
  pets: "Pets",
  social: "Social style",
  work: "Work / study",
};

const lifestyleValueLabels: Record<string, string> = {
  early: "Early riser",
  regular: "Regular hours",
  late: "Night owl",
  flexible: "Flexible",
  very_tidy: "Very tidy",
  tidy: "Tidy",
  relaxed: "Relaxed about mess",
  quiet: "Quiet home",
  moderate: "Some noise is fine",
  social: "Social",
  rare: "Guests rarely",
  occasional: "Guests occasionally",
  frequent: "Guests often",
  no: "Non-smoker",
  yes: "Smoker",
  outside_only: "Smokes outside only",
  never: "Doesn't drink",
  occasionally: "Drinks occasionally",
  often: "Drinks often",
  vegetarian: "Vegetarian",
  non_vegetarian: "Non-vegetarian",
  mixed: "Mixed kitchen",
  has_pets: "Has a pet",
  wants_pets: "Would like a pet",
  allergic: "Pet allergy",
  no_preference: "Pets: no preference",
  private: "Keeps to themselves",
  balanced: "Balanced",
  wfh: "Works from home",
  office: "Works at an office",
  hybrid: "Hybrid work",
  student: "Student schedule",
};

const cookingValueLabels: Record<string, string> = {
  often: "Cooks often",
  sometimes: "Cooks sometimes",
  rarely: "Rarely cooks",
};

/** Short, neutral tag text for a lifestyle answer. Avoids moral judgement (KB §7). */
export function lifestyleValueLabel(key: LifestyleKey, value: string): string {
  if (key === "cooking") return cookingValueLabels[value] ?? value;
  if (key === "social" && value === "social") return "Sociable";
  if (key === "noise" && value === "social") return "Lively home";
  return lifestyleValueLabels[value] ?? value;
}
