import "server-only";
import type { RealtimeEvent } from "@/lib/messaging/types";

/**
 * In-process event bus for the realtime stream (Phase 10, D121). Events are addressed to a user,
 * never to a "room": the publisher decides who may receive each event (the two participants of a
 * conversation, read from the database at that moment), so there is nothing a client can join or
 * subscribe to by itself.
 *
 * Single-process only: with several server instances, each instance only reaches the streams it
 * holds. Messages are always saved first and every page reload or reconnect re-reads them, so
 * nothing is lost — but live delivery across instances needs a shared channel (e.g. Postgres
 * LISTEN/NOTIFY or a managed service) behind this same interface.
 */

type Listener = (event: RealtimeEvent) => void;

/** Live streams per user. More than this and the oldest stream is closed. */
export const MAX_STREAMS_PER_USER = 5;

interface Subscription {
  listener: Listener;
  close: () => void;
}

const globalForBus = globalThis as unknown as { __roomsharingBus?: Map<string, Subscription[]> };
const streams = (globalForBus.__roomsharingBus ??= new Map<string, Subscription[]>());

/** Registers a stream for `userId`. Returns the unsubscribe function. */
export function subscribe(userId: string, listener: Listener, close: () => void): () => void {
  const list = streams.get(userId) ?? [];
  const subscription: Subscription = { listener, close };
  list.push(subscription);
  while (list.length > MAX_STREAMS_PER_USER) list.shift()?.close();
  streams.set(userId, list);
  return () => {
    const current = streams.get(userId);
    if (!current) return;
    const next = current.filter((s) => s !== subscription);
    if (next.length > 0) streams.set(userId, next);
    else streams.delete(userId);
  };
}

/** Delivers `event` to every live stream of `userId`. A failing stream never blocks others. */
export function publish(userId: string, event: RealtimeEvent): void {
  for (const subscription of streams.get(userId) ?? []) {
    try {
      subscription.listener(event);
    } catch {
      subscription.close();
    }
  }
}

export function streamCount(userId: string): number {
  return streams.get(userId)?.length ?? 0;
}

/** Tests only. */
export function resetBusForTests() {
  for (const list of streams.values()) for (const s of list) s.close();
  streams.clear();
}
