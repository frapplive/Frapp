/**
 * Invite tokens arrive as a pasted secret, a `?token=` query on `/join`, or a
 * full web/app URL (`app.frapp.live/join?token=…`, `frapp://join?token=…`).
 *
 * Extraction lives in `@repo/validation` so web `/join` and the phone's cannot
 * drift. The remembered invite is mobile-only: it waits through the sign-in
 * at its door, and a relaunch, until it is joined or left.
 */

import { useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { JOIN_MARK_MS } from "@repo/hooks/join-mark";
import {
  extractInviteToken,
  extractInviteTokenFromQuery,
} from "@repo/validation";

export {
  extractInviteToken,
  extractInviteTokenFromQuery,
} from "@repo/validation";

/** The route params an invite can arrive in: `?token=`, `?invite=`, `?code=`. */
export type InviteParams = {
  token?: string | string[];
  invite?: string | string[];
  code?: string | string[];
};

/**
 * The invite `/join`'s params carry, or null.
 */
export function inviteFromParams(params: InviteParams): string | null {
  const paramValue = (value: string | string[] | undefined): string | null => {
    if (typeof value === "string") return value;
    if (Array.isArray(value) && typeof value[0] === "string") {
      return value[0];
    }
    return null;
  };
  return extractInviteToken(
    extractInviteTokenFromQuery((key) => {
      switch (key) {
        case "token":
          return paramValue(params.token);
        case "invite":
          return paramValue(params.invite);
        case "code":
          return paramValue(params.code);
      }
    }),
  );
}

/**
 * `wentIn` marks one gone in at its own door, by a way in or by Continue
 * (#5625): a sign-in can leave the app, and whoever comes back to it is in its
 * room. Web keeps the same mark (`apps/web/frapp/start/invite/door-mark.ts`).
 */
type RememberedInvite = { token: string; wentIn: boolean; at: number };

const STORAGE_KEY = "frapp.mobile.pending-invite";
/** As long as a personal invite lives (#5625): past that it can't be joined. */
export const REMEMBER_INVITE_MS = 7 * 24 * 60 * 60 * 1000;

let remembered: RememberedInvite | null = null;
let hydration: Promise<void> | null = null;
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

/**
 * Kept on the phone as well as in memory (#5625): a sign-in can leave the app
 * (the email's link opens it again, Android may close it under the provider's
 * page), and the invite has to be waiting when they come back.
 */
function persist(): void {
  const value = remembered;
  void (async () => {
    try {
      if (value) await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      else await AsyncStorage.removeItem(STORAGE_KEY);
    } catch {
      // Memory still holds it for this run; only a relaunch would lose it.
    }
  })();
}

function parse(raw: string | null, now: number): RememberedInvite | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<RememberedInvite>;
    if (typeof value.token !== "string" || value.token.length === 0) {
      return null;
    }
    if (typeof value.at !== "number" || now - value.at > REMEMBER_INVITE_MS) {
      return null;
    }
    return { token: value.token, wentIn: value.wentIn === true, at: value.at };
  } catch {
    return null;
  }
}

/**
 * Reads the invite a past run left on the phone, once per run. Memory wins:
 * an invite remembered in this run is newer than anything stored.
 */
export function hydrateRememberedInvite(now = Date.now()): Promise<void> {
  hydration ??= (async () => {
    let raw: string | null = null;
    try {
      raw = await AsyncStorage.getItem(STORAGE_KEY);
    } catch {
      return;
    }
    if (remembered) return;
    const stored = parse(raw, now);
    if (stored) {
      remembered = stored;
      changed();
    } else if (raw) {
      persist();
    }
  })();
  return hydration;
}

/**
 * Set while an invite is kept across a sign-out (#5775): its screen signs out
 * and back in to the same invite, so closing it, which forgets an invite
 * nobody went into, must leave this one. Cleared by the next remember or
 * consume.
 */
let keptThroughSignOut = false;

/** Remember `token`, at its door, for the sign-in after this sign-out (#5775). */
export function keepInviteThroughSignOut(token: string): void {
  rememberInviteToken(token);
  keptThroughSignOut = true;
}

/** Whether the remembered invite is being kept across a sign-out (#5775). */
export function inviteKeptThroughSignOut(): boolean {
  return keptThroughSignOut && remembered !== null;
}

/**
 * Remembers an invite until it is joined or left: across the sign-in at its
 * door, and across a relaunch. `wentIn` marks one gone in at that door.
 */
export function rememberInviteToken(
  token: string | null,
  { wentIn = false }: { wentIn?: boolean } = {},
): void {
  if (!token || token.length === 0) return;
  keptThroughSignOut = false;
  remembered = { token, wentIn, at: Date.now() };
  persist();
  changed();
}

/** The remembered invite, left in place (`consumeRememberedInviteToken` takes it). */
export function peekRememberedInviteToken(): string | null {
  return remembered?.token ?? null;
}

/** Whether `token` is the remembered invite, and its door was gone in at just now. */
export function wentInAtInvite(token: string, now = Date.now()): boolean {
  return (
    remembered?.token === token &&
    remembered.wentIn &&
    now - remembered.at <= JOIN_MARK_MS
  );
}

/** Forgets the invite: it was joined or left, or the member signed out. */
export function consumeRememberedInviteToken(): string | null {
  keptThroughSignOut = false;
  const token = remembered?.token ?? null;
  if (remembered) {
    remembered = null;
    persist();
    changed();
  }
  return token;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The remembered invite, live: re-renders when one is remembered, taken, or
 * read back from the phone after a relaunch.
 */
export function useRememberedInviteToken(): string | null {
  useEffect(() => {
    void hydrateRememberedInvite();
  }, []);
  return useSyncExternalStore(
    subscribe,
    peekRememberedInviteToken,
    peekRememberedInviteToken,
  );
}

/** Test-only: forget memory and the once-per-run read. */
export function resetRememberedInviteForTests(): void {
  remembered = null;
  hydration = null;
  changed();
}

let handledLinkUrl: string | null = null;

/**
 * The invite token in an opened link, once per link.
 *
 * `Linking.useURL()` answers with the URL that launched the app for as long as
 * the process lives, not only at the moment a link opens it. Read on every
 * visit to `/join`, an invite already joined would open again every time they
 * came back (#3350).
 * A link that carries no token isn't marked, so a later one still counts.
 */
export function takeInviteTokenFromLink(url: string | null): string | null {
  if (!url || url === handledLinkUrl) return null;
  const token = extractInviteToken(url);
  if (token) handledLinkUrl = url;
  return token;
}

/**
 * The invite token `takeInviteTokenFromLink` would return for `url`, without
 * marking the link handled: for a render that has to know an invite is on its
 * way before the effect that applies it runs.
 */
export function peekInviteTokenFromLink(url: string | null): string | null {
  if (!url || url === handledLinkUrl) return null;
  return extractInviteToken(url);
}
