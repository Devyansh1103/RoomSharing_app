"use client";

import { useCallback, useRef, useState } from "react";
import { deleteJson, postJson } from "@/features/auth/api-client";
import type { RoommateActionValue } from "@/lib/discovery/types";

export type ActionOutcome =
  | { ok: true }
  /** `gone`: the person is no longer in discovery (hidden, deactivated, …). */
  | { ok: false; gone: boolean; message: string };

/**
 * Like / pass / undo through the API. One request per person at a time: further clicks,
 * swipes or key presses for that person are ignored until it settles, so a choice can't be
 * sent twice by accident (the server is idempotent as well).
 */
export function useRoommateActions() {
  const inFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  const run = useCallback(
    async (
      profileId: string,
      action: RoommateActionValue | null,
    ): Promise<ActionOutcome | null> => {
      if (inFlight.current.has(profileId)) return null;
      inFlight.current.add(profileId);
      setBusy(new Set(inFlight.current));
      const url = `/api/discovery/roommates/${profileId}/action`;
      const result = action ? await postJson(url, { action }) : await deleteJson(url);
      inFlight.current.delete(profileId);
      setBusy(new Set(inFlight.current));
      if (result.ok) return { ok: true };
      return { ok: false, gone: result.status === 404, message: result.message };
    },
    [],
  );

  return {
    busy,
    decide: (profileId: string, action: RoommateActionValue) => run(profileId, action),
    undo: (profileId: string) => run(profileId, null),
  };
}

export const firstName = (displayName: string) => displayName.split(" ")[0];
