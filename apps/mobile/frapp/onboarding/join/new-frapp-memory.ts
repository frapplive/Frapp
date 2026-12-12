import { useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * The phone's memory of the new Frapp's switch, and the join flow's latch
 * (Cutover 4.2, #6560): what `join-preview.ts` decides with. Kept apart from
 * the session so the new Frapp's layout can write it without reading Auth.
 */
const STORAGE_KEY = "frapp.mobile.new-frapp-on";

let remembered: boolean | null = null;
let hydration: Promise<void> | null = null;
let latched = false;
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

/** Reads the last answer a past run left on the phone, once per run. */
export function hydrateRememberedNewFrapp(): Promise<void> {
  hydration ??= (async () => {
    let raw: string | null = null;
    try {
      raw = await AsyncStorage.getItem(STORAGE_KEY);
    } catch {
      // Unreadable: treated as off, today's join.
    }
    // An answer given in this run is newer than anything stored.
    if (remembered !== null) return;
    remembered = raw === "1";
    changed();
  })();
  return hydration;
}

/** What the switch last answered for an account on this phone. */
export function rememberNewFrapp(on: boolean): void {
  if (remembered === on) return;
  remembered = on;
  void AsyncStorage.setItem(STORAGE_KEY, on ? "1" : "0").catch(() => {
    // Memory still holds it for this run.
  });
  changed();
}

/** The flow reached the chapter, or went to today's join: the latch ends. */
export function endJoinFlow(): void {
  if (!latched) return;
  latched = false;
  changed();
}

function snapshot(): string {
  return `${String(remembered)}:${String(latched)}`;
}

/** The flow opened in the new Frapp: it stays there until `endJoinFlow`. */
export function latchJoinFlow(): void {
  if (latched) return;
  latched = true;
  changed();
}

/** The memory and the latch, live: null while the memory is unread. */
export function useNewFrappMemory(): {
  remembered: boolean | null;
  latched: boolean;
} {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void hydrateRememberedNewFrapp();
  }, []);
  return { remembered, latched };
}

type PreviewRead = {
  isPending: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  data?: { on?: boolean } | undefined;
};

/** Writes a signed-in read's answer to the phone's memory. */
export function useRememberPreviewAnswer(read: PreviewRead): void {
  const on = read.data?.on;
  useEffect(() => {
    if (typeof on === "boolean") rememberNewFrapp(on);
  }, [on]);
}

/** Test-only: forget the memory, the latch and the once-per-run read. */
export function resetJoinPreviewForTests(): void {
  remembered = null;
  hydration = null;
  latched = false;
  changed();
}
