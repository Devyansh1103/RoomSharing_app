/*
 * SYNTHETIC SAMPLE DATA — Phase 1 UI preview only.
 * Every person, place and message under src/data/demo is fictional. None of it represents a
 * real user, a real address, or a real verification result. Replace with API data in later
 * phases. UI components receive this data through props; only page/feature entry points
 * import from this folder.
 */
import type { Locality, Money } from "@/types/domain";

export const DEMO_CITY = "Demo City";

export function inr(rupees: number): Money {
  return { amountMinor: rupees * 100, currency: "INR" };
}

export function locality(name: string): Locality {
  return { name, city: DEMO_CITY };
}

/** Fictional localities used across the sample data. */
export const localities = {
  banyanPark: locality("Banyan Park"),
  lakeview: locality("Lakeview Layout"),
  oldMill: locality("Old Mill Road"),
  riverside: locality("Riverside Colony"),
  sunrise: locality("Sunrise Nagar"),
  cedar: locality("Cedar Heights"),
  station: locality("Station Quarter"),
  hillcrest: locality("Hillcrest Extension"),
} as const;
