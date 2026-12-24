"use client";

import type { FindMemory, FindPlace } from "@repo/hooks/use-find-flow";

const KEPT = "frapp:find-your-chapter";

/**
 * This tab's place in finding a chapter: a reload in the middle, and coming
 * back from starting one, find it as it was left. It is one account's
 * (`FindPlace.userId`), so whoever signs in next starts afresh.
 */
export const placeInThisTab: FindMemory = {
  read: () => {
    try {
      return JSON.parse(
        sessionStorage.getItem(KEPT) ?? "null",
      ) as FindPlace | null;
    } catch {
      return null;
    }
  },
  write: (left) => {
    try {
      if (left) sessionStorage.setItem(KEPT, JSON.stringify(left));
      else sessionStorage.removeItem(KEPT);
    } catch {
      // Storage is off: a reload starts the search again.
    }
  },
};
