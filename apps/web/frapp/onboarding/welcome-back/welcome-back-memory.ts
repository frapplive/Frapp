"use client";

import { useSyncExternalStore } from "react";
import { readHeldAccounts, withHeldAccount } from "@repo/hooks/welcome-back";

/**
 * What this browser remembers for Welcome back (Cutover 4.6, #6564): the
 * accounts it has held, so Welcome back shows once per account per browser,
 * and the one account whose first channel still owes the "Signed in on this
 * browser" card. Client-only: nothing here is sent anywhere. The phone's twin
 * is `apps/mobile/frapp/onboarding/welcome-back/welcome-back-memory.ts`.
 *
 * Storage can be refused (a private window, blocked site data); every read
 * and write is guarded, and memory carries this visit on its own.
 */
const HELD_KEY = "frapp.web.accounts-held";
const CARD_KEY = "frapp.web.signed-in-card";

let held: string[] | undefined;
let cardFor: string | null = null;
const listeners = new Set<() => void>();

function read(): void {
  if (held !== undefined) return;
  let rawHeld: string | null = null;
  let rawCard: string | null = null;
  try {
    rawHeld = window.localStorage.getItem(HELD_KEY);
    rawCard = window.localStorage.getItem(CARD_KEY);
  } catch {
    // Refused: nothing held, the same as a new browser.
  }
  held = readHeldAccounts(rawHeld);
  cardFor = rawCard || null;
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Memory still holds it for this visit.
  }
}

function changed(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** This browser has held `userId`: Welcome back never shows for it here again. */
export function rememberHeldAccount(userId: string): void {
  read();
  // Read again before writing: another tab may have added an account since
  // this one first read, and a write from what this tab read would drop it.
  let stored: string[] = [];
  try {
    stored = readHeldAccounts(window.localStorage.getItem(HELD_KEY));
  } catch {
    // Refused: this visit's memory is all there is.
  }
  const merged = (held ?? []).reduce(withHeldAccount, stored);
  held = withHeldAccount(merged, userId);
  write(HELD_KEY, JSON.stringify(held));
  changed();
}

/** The first channel after Welcome back owes `userId` the signed-in card. */
export function owesSignedInCard(userId: string): void {
  read();
  cardFor = userId;
  write(CARD_KEY, userId);
  changed();
}

/** The card was dismissed, or its phone signed out: it never comes back. */
export function settleSignedInCard(): void {
  read();
  if (cardFor === null) return;
  cardFor = null;
  write(CARD_KEY, null);
  changed();
}

function snapshot(): string {
  read();
  return `${(held ?? []).join(",")}|${cardFor ?? ""}`;
}

/** The server has no storage: nothing held, nothing owed, decided on the client. */
function serverSnapshot(): string {
  return "?";
}

/** The memory, live. `held` is undefined only while rendering on the server. */
export function useWelcomeBackMemory(): {
  held: readonly string[] | undefined;
  cardFor: string | null;
} {
  const seen = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  if (seen === "?") return { held: undefined, cardFor: null };
  return { held, cardFor };
}

/** Test-only: forget what this visit read, as a new browser. */
export function resetWelcomeBackMemoryForTests(): void {
  held = undefined;
  cardFor = null;
  changed();
}
