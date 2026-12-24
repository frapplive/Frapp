"use client";

import { useSyncExternalStore } from "react";
import { changeListeners } from "@repo/hooks/change-listeners";
import {
  readSettledAccounts,
  withSettledAccount,
  type SettledAccounts,
} from "@repo/hooks/signed-in-card";

/**
 * The accounts this browser has nothing more to say to after signing in
 * (`signed-in-card.tsx`): each answers once per browser. Client-only: nothing
 * here is sent anywhere. The phone's twin is
 * `apps/mobile/frapp/chat/signed-in-memory.ts`.
 *
 * Storage can be refused (a private window, blocked site data); every read
 * and write is guarded, and memory carries this visit on its own. The key is
 * the one Welcome back kept its accounts under, so a browser that already
 * asked doesn't ask again.
 */
const KEY = "frapp.web.accounts-held";

let settled: string[] | undefined;
const { changed, subscribe } = changeListeners();

function stored(): string[] {
  try {
    return readSettledAccounts(window.localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

/** Nothing more to say to `userId` in this browser. */
export function settleSignedIn(userId: string): void {
  // Read again before writing: another tab may have settled an account since
  // this one first read, and this write would drop it.
  settled = withSettledAccount(
    (settled ?? []).reduce(withSettledAccount, stored()),
    userId,
  );
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settled));
  } catch {
    // Memory still holds it for this visit.
  }
  changed();
}

const snapshot = () => (settled ??= stored());
const serverSnapshot = () => undefined;

export function useSettledAccounts(): SettledAccounts {
  return {
    settled: useSyncExternalStore(subscribe, snapshot, serverSnapshot),
    settle: settleSignedIn,
  };
}

/** Test-only: forget what this visit read, as a new browser. */
export function resetSignedInMemoryForTests(): void {
  settled = undefined;
  changed();
}
