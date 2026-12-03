import { lifecycleRoute } from "@/server/listings/http";

/** POST /api/listings/:listingId/confirm-availability — "still available" (KB §8). */
export const POST = lifecycleRoute("confirmAvailability");
