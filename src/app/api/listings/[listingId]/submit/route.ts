import { lifecycleRoute } from "@/server/listings/http";

/** POST /api/listings/:listingId/submit — owner lifecycle action (see OWNER_TRANSITIONS). */
export const POST = lifecycleRoute("submit");
