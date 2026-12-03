import { NextResponse, type NextRequest } from "next/server";
import { requireApiUser } from "@/server/auth/guard";
import { isSessionStillValid } from "@/server/auth/session";
import { apiRoute } from "@/server/http/handler";
import { limitRealtimeConnects } from "@/server/messaging/http";
import { subscribe } from "@/server/realtime/bus";

/** A comment line this often keeps proxies from closing an idle stream. */
const HEARTBEAT_MS = 25_000;
/** How often the session behind an open stream is checked again (sign-out, expiry, suspension). */
const SESSION_RECHECK_MS = 30_000;
/** Browsers reconnect after this long when the stream drops. */
const RETRY_MS = 3_000;

/**
 * GET /api/realtime — the signed-in user's live event stream (Server-Sent Events, D120).
 *
 * - Authenticated with the existing session cookie; the user id comes from the session only.
 * - Carries only events addressed to this user by the server: new messages, read positions and
 *   typing in conversations they take part in, and "conversation ended". There is nothing a client
 *   can subscribe to by itself, so there is nothing to authorize per room.
 * - The session is re-checked every 30 s; when it has ended, a `session` event is sent and the
 *   stream closes (the browser must not reconnect — a new connection would get 401 anyway).
 * - Events are hints for the UI. Everything they carry is already saved and is re-read over REST
 *   after a reconnect, so a missed event never loses data.
 */
export const GET = apiRoute("realtime.stream", async (request: NextRequest) => {
  const auth = await requireApiUser(request);
  if (!auth.ok) return auth.response;
  const limited = limitRealtimeConnects(auth);
  if (limited) return limited;

  const userId = auth.user.id;
  const sessionId = auth.sessionId;
  const encoder = new TextEncoder();
  let stop: () => void = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let unsubscribe: (() => void) | null = null;
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      let recheck: ReturnType<typeof setInterval> | null = null;

      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        if (recheck) clearInterval(recheck);
        unsubscribe?.();
        request.signal.removeEventListener("abort", close);
        try {
          controller.close();
        } catch {
          // Already closed by the client.
        }
      };
      stop = close;

      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          close();
        }
      };
      const send = (event: string, data: unknown) =>
        write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

      write(`retry: ${RETRY_MS}\n\n`);
      send("ready", {});

      unsubscribe = subscribe(
        userId,
        (event) => send(event.type, event),
        // Too many streams for this user: the oldest is told why, then closed.
        () => {
          send("replaced", {});
          close();
        },
      );

      heartbeat = setInterval(() => write(`: keep-alive\n\n`), HEARTBEAT_MS);
      recheck = setInterval(() => {
        isSessionStillValid(sessionId).then(
          (valid) => {
            if (valid) return;
            send("session", { reason: "ended" });
            close();
          },
          // Database briefly unreachable: keep the stream; the next check decides.
          () => {},
        );
      }, SESSION_RECHECK_MS);

      if (request.signal.aborted) close();
      else request.signal.addEventListener("abort", close);
    },
    cancel() {
      stop();
    },
  });

  return auth.finalize(
    new NextResponse(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        // no-transform keeps response compression from buffering the stream.
        "Cache-Control": "no-cache, no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    }),
  );
});
