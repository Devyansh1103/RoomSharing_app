import "server-only";
import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { EnvConfigError } from "@/server/env";
import { errorKind, log } from "@/server/logger";
import { isDatabaseUnavailable } from "./errors";
import { errors } from "./responses";

type Handler<C> = (request: NextRequest, context: C) => Promise<Response>;

/**
 * Wraps a route handler so no exception detail (stack, SQL, Prisma message) ever reaches
 * the client. Database outages become 503; everything else becomes a generic 500.
 */
export function apiRoute<C = unknown>(name: string, handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      // Framework control flow (prerender bail-outs, redirects) must reach Next.js.
      unstable_rethrow(error);
      if (isDatabaseUnavailable(error)) {
        log.error("api.database_unavailable", { route: name, ...errorKind(error) });
        return errors.serviceUnavailable();
      }
      if (error instanceof EnvConfigError) {
        log.error("api.misconfigured", { route: name });
        return errors.serviceUnavailable();
      }
      log.error("api.unhandled_error", { route: name, ...errorKind(error) });
      return errors.internal();
    }
  };
}
