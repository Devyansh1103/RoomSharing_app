"use client";

import { useEffect } from "react";

/**
 * Asks the browser to confirm before closing or reloading the tab while there are unsaved
 * changes. (In-app link navigation is not intercepted; forms keep their own Cancel step.)
 */
export function useUnsavedChangesWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [active]);
}
