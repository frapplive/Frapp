import { useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { changeListeners } from "@repo/hooks/change-listeners";
import {
  readSettledAccounts,
  withSettledAccount,
  type SettledAccounts,
} from "@repo/hooks/signed-in-card";

/**
 * The accounts this phone has nothing more to say to after signing in
 * (`signed-in-card.tsx`): each answers once per install. Client-only: nothing
 * here is sent anywhere. Read once per run, then held in memory. Web's twin is
 * `apps/web/frapp/chat/signed-in-memory.ts`.
 *
 * The key is the one Welcome back kept its accounts under, so a phone that
 * already asked doesn't ask again.
 */
const KEY = "frapp.mobile.accounts-held";

let settled: string[] | undefined;
// Settled before what a past run stored had been read.
let early: string[] = [];
let hydration: Promise<void> | null = null;
const { changed, subscribe } = changeListeners();

/** Reads what a past run left, once per run. */
function hydrate(): Promise<void> {
  hydration ??= (async () => {
    // Unreadable: nothing settled, the same as a fresh install.
    const raw = await AsyncStorage.getItem(KEY).catch(() => null);
    settled = early.reduce(withSettledAccount, readSettledAccounts(raw));
    changed();
  })();
  return hydration;
}

/**
 * Nothing more to say to `userId` on this phone. Held at once, and written
 * only over what a past run stored, so it never drops another account.
 */
export function settleSignedIn(userId: string): void {
  if (settled) settled = withSettledAccount(settled, userId);
  else early = withSettledAccount(early, userId);
  changed();
  void hydrate()
    .then(() => AsyncStorage.setItem(KEY, JSON.stringify(settled)))
    .catch(() => {
      // Memory still holds it for this run.
    });
}

const snapshot = () => settled;

export function useSettledAccounts(): SettledAccounts {
  const held = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void hydrate();
  }, []);
  return { settled: held, settle: settleSignedIn };
}

/** Test-only: forget everything, as a fresh install. */
export function resetSignedInMemoryForTests(): void {
  settled = undefined;
  early = [];
  hydration = null;
  changed();
}
