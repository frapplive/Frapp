"use client";

import { useEffect, useState } from "react";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { useGateOpen } from "./kept-gate";
import {
  useSignedInDevices,
  useSignOutDevice,
  type SignedInDevice,
} from "./signed-in-devices";
import { useListChapters } from "./use-chapters";
import { useActiveChapterId } from "./use-frapp-client";
import { useViewerUserId } from "./use-user";

/**
 * What a channel says over its composer to someone who has just signed in
 * (`spec/behavior/onboarding.md` § Back on a new device): another phone of
 * theirs is still signed in, with a way to sign it out from here. Both apps'
 * `chat/signed-in-card.tsx` draw it, and each keeps its own memory of the
 * accounts it has nothing more to say to (the phone's AsyncStorage, the
 * browser's localStorage).
 *
 * Signing an old phone out is a security control, so a read that fails settles
 * nothing: the next channel asks again.
 */

/**
 * How long after signing in the card may show. Under the three days Chat waits
 * after "Not now" (`PUSH_REMINDER_DELAY_MS`), so it never asks a member about
 * notifications again before that is up.
 */
export const JUST_SIGNED_IN_MS = 2 * 24 * 60 * 60 * 1000;

/** How many accounts a device remembers; the oldest drop off. */
export const SETTLED_ACCOUNTS_MAX = 20;

/** The stored list of accounts, read leniently. */
export function readSettledAccounts(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string" && !!id)
      : [];
  } catch {
    return [];
  }
}

/** The list with `userId` added last, capped at `SETTLED_ACCOUNTS_MAX`. */
export function withSettledAccount(
  settled: readonly string[],
  userId: string,
): string[] {
  const rest = settled.filter((id) => id !== userId);
  return [...rest, userId].slice(-SETTLED_ACCOUNTS_MAX);
}

/** This device's own row in the devices list. */
export function thisDevice(
  devices: readonly SignedInDevice[] | undefined,
): SignedInDevice | null {
  return devices?.find((device) => device.current) ?? null;
}

/** The member's other phone still signed in: the most recently used one. */
export function otherSignedInPhone(
  devices: readonly SignedInDevice[] | undefined,
): SignedInDevice | null {
  let best: SignedInDevice | null = null;
  for (const device of devices ?? []) {
    if (device.current || device.app !== "mobile") continue;
    const at = Date.parse(device.last_seen_at ?? "");
    const bestAt = Date.parse(best?.last_seen_at ?? "");
    if (!best || (Number.isFinite(at) && !(at <= bestAt))) best = device;
  }
  return best;
}

/**
 * When this device signed in, if that was just now. Null for an older session,
 * and for one from before signed-in devices began, which has no time.
 */
export function justSignedInAt(
  devices: readonly SignedInDevice[],
  now: Date = new Date(),
): number | null {
  const at = Date.parse(thisDevice(devices)?.signed_in_at ?? "");
  return Number.isFinite(at) && now.getTime() - at <= JUST_SIGNED_IN_MS
    ? at
    : null;
}

/** A device's memory of the accounts it has nothing more to say to. */
export interface SettledAccounts {
  /** Undefined while it is still being read. */
  settled: readonly string[] | undefined;
  settle: (userId: string) => void;
}

/**
 * The note over the message box: which phone is still signed in, and the way
 * to sign it out.
 */
export const signedInNote = (
  label: string,
  signOut: { pending: boolean; onPress: () => void },
) =>
  ({
    symbol: "phoneApp",
    says: SIGNED_IN_CARD_WORDS.stillSignedIn(label),
    action: { label: SIGNED_IN_CARD_WORDS.signOut, ...signOut },
  }) as const;

/**
 * The card's state: whether this member has just signed in here, the note on
 * their other phone, and signing it out, which tells `onSignedOut` its label
 * once it is out. `close` is for good. The devices list is read only while it is still a
 * question, so not for an account that has settled it.
 */
export function useSignedInCard({
  settled,
  settle,
  onSignedOut,
}: SettledAccounts & { onSignedOut: (label: string) => void }) {
  const viewerId = useViewerUserId();
  // Not while the app is a saved copy: the list would be an old one.
  const asking =
    useGateOpen() &&
    !!viewerId &&
    settled !== undefined &&
    !settled.includes(viewerId);
  const devices = useSignedInDevices({ enabled: asking });
  const list = asking ? devices.data : undefined;
  const signedInAt = list ? justSignedInAt(list) : null;
  const over = list !== undefined && signedInAt === null;
  useEffect(() => {
    if (over && viewerId) settle(viewerId);
  }, [over, viewerId, settle]);

  const activeChapterId = useActiveChapterId();
  const chapters = useListChapters({ enabled: asking }).data;
  const madeAt = Date.parse(
    (Array.isArray(chapters) ? chapters : []).find(
      (row) => row.chapter_id === activeChapterId,
    )?.chapter?.created_at ?? "",
  );

  const signOut = useSignOutDevice();
  const [failed, setFailed] = useState(false);
  const other = signedInAt === null ? null : otherSignedInPhone(list);
  const signOutOther = () => {
    if (!other) return;
    setFailed(false);
    signOut.mutate(other.session_id, {
      onSuccess: () => onSignedOut(other.label),
      onError: () => setFailed(true),
    });
  };
  return {
    note:
      other &&
      signedInNote(other.label, {
        pending: signOut.isPending,
        onPress: signOutOther,
      }),
    /** Back in a chapter that was there before, not one started since. */
    back: signedInAt !== null && madeAt < signedInAt,
    failed,
    signOutOther,
    close: () => {
      if (viewerId) settle(viewerId);
    },
  };
}
