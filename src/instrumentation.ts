/**
 * Runs once when a Next.js server starts. Validates server configuration up front so a
 * missing or malformed variable fails fast with a clear message (names only, never values)
 * instead of surfacing as a confusing error on the first request. Then starts the notification
 * delivery worker (Phase 11) and the verification expiry sweep (Phase 12).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // `next build` prerenders without needing a database; validate at run time only.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { getServerEnv } = await import("./server/env");
  try {
    getServerEnv();
  } catch (error) {
    console.error(
      `\n${error instanceof Error ? error.message : String(error)}\nSee .env.example.\n`,
    );
    if (process.env.NODE_ENV === "production") throw error;
    return;
  }
  // Phase 11: send queued email and push copies of notifications (NOTIFICATION_WORKER=off to skip).
  const { startDeliveryWorker } = await import("./server/notifications/delivery");
  startDeliveryWorker();
  // Phase 12: record verification checks whose time is up (same switch as the worker).
  if (getServerEnv().NOTIFICATION_WORKER === "on") {
    const { startVerificationExpirySweep } = await import("./server/verification/expiry");
    startVerificationExpirySweep();
  }
}
