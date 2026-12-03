import { z } from "zod";

/** POST /api/discovery/roommates/:profileId/action. Unknown keys are rejected. */
export const roommateActionSchema = z
  .object({
    action: z.enum(["LIKE", "PASS"], { error: "Choose LIKE or PASS." }),
  })
  .strict();
