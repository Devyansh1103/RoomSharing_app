"use client";

import { useCallback, useRef, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { deleteJson, postJson } from "@/features/auth/api-client";

/**
 * Save / unsave a listing through the API (the database is the source of truth, not the
 * browser). One request per listing at a time: repeated clicks while a request is in flight
 * are ignored. The caller updates its UI optimistically through `onChange` and gets the
 * previous state back if the request fails, with an error toast — nothing fails silently.
 */
export function useSaveListing(onChange: (listingId: string, saved: boolean) => void) {
  const toast = useToast();
  const inFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  const toggle = useCallback(
    async (listingId: string, currentlySaved: boolean) => {
      if (inFlight.current.has(listingId)) return;
      inFlight.current.add(listingId);
      setBusy(new Set(inFlight.current));
      const next = !currentlySaved;
      onChange(listingId, next);
      const url = `/api/saved-listings/${listingId}`;
      const result = next ? await postJson(url) : await deleteJson(url);
      inFlight.current.delete(listingId);
      setBusy(new Set(inFlight.current));
      if (result.ok) {
        toast({
          tone: "success",
          title: next ? "Saved" : "Removed from saved",
          description: next ? "Find it any time under Saved rooms." : undefined,
        });
        return;
      }
      onChange(listingId, currentlySaved);
      toast({
        tone: "neutral",
        title: next ? "Couldn't save this listing" : "Couldn't remove this listing",
        description: result.message,
      });
    },
    [onChange, toast],
  );

  return { toggle, busy };
}
