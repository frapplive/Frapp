import { useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { readHeldAccounts, withHeldAccount } from "@repo/hooks/welcome-back";

/**
 * What this phone remembers for Welcome back (Cutover 4.6, #6564): the
 * accounts it has held, so Welcome back shows once per account per install,
 * and the one account whose first channel still owes the "Signed in on this
 * iPhone" card. Client-only: nothing here is sent anywhere. Kept like
 * `new-frapp-memory.ts`: read once per run, then held in memory.
 *
 * Web's twin is `apps/web/frapp/onboarding/welcome-back/welcome-back-memory.ts`
 * (localStorage); the list's rules are `@repo/hooks/welcome-back`.
 */
const HELD_KEY = "frapp.mobile.accounts-held";
const CARD_KEY = "frapp.mobile.signed-in-card";

let held: string[] | undefined;
let cardFor: string | null = null;
let hydration: Promise<void> | null = null;
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads what a past run left, once per run. */
export function hydrateWelcomeBackMemory(): Promise<void> {
  hydration ??= (async () => {
    let rawHeld: string | null = null;
    let rawCard: string | null = null;
    try {
      [rawHeld, rawCard] = await Promise.all([
        AsyncStorage.getItem(HELD_KEY),
        AsyncStorage.getItem(CARD_KEY),
      ]);
    } catch {
      // Unreadable: nothing held, the same as a fresh install.
    }
    // Anything added in this run is newer than what was stored, and goes
    // last; the list is capped as every write caps it.
    const stored = readHeldAccounts(rawHeld);
    held = (held ?? []).reduce(withHeldAccount, stored);
    cardFor ??= rawCard || null;
    changed();
  })();
  return hydration;
}

/**
 * This phone has held `userId`: Welcome back never shows for it here again.
 * Held in memory at once; written only once what a past run stored has been
 * read and merged in, so a remember before the first read (joining's
 * welcome on a cold launch, ahead of the gate) never overwrites the list.
 */
export function rememberHeldAccount(userId: string): void {
  held = withHeldAccount(held ?? [], userId);
  changed();
  void hydrateWelcomeBackMemory()
    .then(() => AsyncStorage.setItem(HELD_KEY, JSON.stringify(held ?? [])))
    .catch(() => {
      // Memory still holds it for this run.
    });
}

/** The first channel after Welcome back owes `userId` the signed-in card. */
export function owesSignedInCard(userId: string): void {
  cardFor = userId;
  void AsyncStorage.setItem(CARD_KEY, userId).catch(() => undefined);
  changed();
}

/** The card was dismissed, or its phone signed out: it never comes back. */
export function settleSignedInCard(): void {
  if (cardFor === null) return;
  cardFor = null;
  void AsyncStorage.removeItem(CARD_KEY).catch(() => undefined);
  changed();
}

function snapshot(): string {
  return `${held === undefined ? "?" : held.join(",")}|${cardFor ?? ""}`;
}

/** The memory, live: `held` is undefined until read. */
export function useWelcomeBackMemory(): {
  held: readonly string[] | undefined;
  cardFor: string | null;
} {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void hydrateWelcomeBackMemory();
  }, []);
  return { held, cardFor };
}

/** Test-only: forget everything, as a fresh install. */
export function resetWelcomeBackMemoryForTests(): void {
  held = undefined;
  cardFor = null;
  hydration = null;
  changed();
}
