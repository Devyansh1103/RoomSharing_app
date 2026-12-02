"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Runs `reset` when the component is hidden or unmounted.
 *
 * With `cacheComponents` enabled, Next.js keeps recently visited routes mounted but hidden
 * (React <Activity>). Transient UI such as menus, popovers and modals should not still be
 * open when the user navigates back, so they call this hook to close themselves.
 * See node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md.
 */
export function useResetOnHide(reset: () => void): void {
  const resetRef = useRef(reset);
  useLayoutEffect(() => {
    resetRef.current = reset;
  });
  useLayoutEffect(() => () => resetRef.current(), []);
}
