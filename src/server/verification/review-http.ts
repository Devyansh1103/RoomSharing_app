import "server-only";
import { verificationErrors } from "./http";
import type { ReviewActionResult } from "./review";

export function reviewActionError(code: Extract<ReviewActionResult, { ok: false }>["code"]) {
  switch (code) {
    case "not-found":
      return verificationErrors.notFound();
    case "own-listing":
      return verificationErrors.ownListing();
    case "claimed":
      return verificationErrors.claimed();
    case "listing-not-live":
      return verificationErrors.notEligible("listing-not-live");
    case "invalid-transition":
      return verificationErrors.invalidTransition();
  }
}
