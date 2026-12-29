"use client";

import { useSyncExternalStore } from "react";

/** Once the page has been on screen, it stays seen until it loads again. */
let seen = false;

function look(): boolean {
  seen ||= document.visibilityState === "visible";
  return seen;
}

function subscribe(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/**
 * False until this page is first on screen. A new version can load while the
 * app is hidden (`new-version.tsx`), and what opens then has been read by
 * nobody.
 */
export function usePageSeen(): boolean {
  return useSyncExternalStore(subscribe, look, () => false);
}
