"use client";

import { useSyncExternalStore } from "react";

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(notify: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(REDUCE_QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/**
 * Whether the person asked their device for less motion, followed live. The
 * server, which can't know, answers yes, so nothing moves before the page
 * has asked.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () =>
      typeof window !== "undefined" &&
      !!window.matchMedia?.(REDUCE_QUERY).matches,
    () => true,
  );
}
