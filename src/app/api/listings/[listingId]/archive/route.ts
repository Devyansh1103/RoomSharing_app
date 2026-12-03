import { lifecycleRoute } from "@/server/listings/http";

/** POST /api/listings/:listingId/archive — owner lifecycle action (see OWNER_TRANSITIONS). */
export const POST = lifecycleRoute("archive");
