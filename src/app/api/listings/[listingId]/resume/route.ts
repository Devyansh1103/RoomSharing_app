import { lifecycleRoute } from "@/server/listings/http";

/** POST /api/listings/:listingId/resume — owner lifecycle action (see OWNER_TRANSITIONS). */
export const POST = lifecycleRoute("resume");
