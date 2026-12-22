"use client";

import { useEffect, useState } from "react";
import { useGateOpen } from "./kept-gate";
import { useSignedInDevices, useSignOutDevice } from "./signed-in-devices";
import { currentUserIdOf, useCurrentUser } from "./use-user";
import {
  WELCOME_BACK_WAIT_MS,
  otherSignedInPhone,
  thisDevice,
  welcomeBackDecision,
  type WelcomeBackGate,
} from "./welcome-back";

/**
 * The gate's Welcome back question (Cutover 4.6, #6564), one home for web's
 * and the phone's gates: an account this device has never held, on a
 * sign-in made today (`welcomeBackDecision`). Each app passes its own memory
 * of the accounts it has held and how to write one to it.
 *
 * The devices list is read only while that is still the question, so once
 * per account per device; an answer that settles it for good is written to
 * the device's memory at once.
 *
 * It never blocks entry (#6564 review): a `/v1/users/me` or devices read that
 * fails, is paused offline (the phone's `offlineFirst` queries pause), or has
 * not answered within `WELCOME_BACK_WAIT_MS` answers `not-due`, and that
 * answer is kept for as long as the gate is mounted, so a read that answers
 * late never takes the member out of the app they are already using.
 */
export function useWelcomeBackDecision({
  held,
  chapterCreatedAt,
  remember,
}: {
  /** This device's memory; undefined while it is still being read. */
  held: readonly string[] | undefined;
  /** When the chapter being opened was created. */
  chapterCreatedAt: string | null | undefined;
  /** Writes `userId` to this device's memory. */
  remember: (userId: string) => void;
}): WelcomeBackGate {
  const me = useCurrentUser();
  const userId = currentUserIdOf(me.data);
  const asking = held !== undefined && !!userId && !held.includes(userId);
  const devices = useSignedInDevices({ enabled: asking });
  const [waited, setWaited] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);

  const decision = welcomeBackDecision({
    held,
    userId,
    userFailed: me.isError || me.fetchStatus === "paused",
    devices: devices.data,
    devicesFailed: devices.isError || devices.fetchStatus === "paused",
    waited,
    chapterCreatedAt,
  });

  const deciding = decision.gate === "deciding";
  useEffect(() => {
    if (!deciding) return;
    const timer = setTimeout(() => setWaited(true), WELCOME_BACK_WAIT_MS);
    return () => clearTimeout(timer);
  }, [deciding]);

  // Kept once given up: set while rendering, React's pattern for state
  // derived from an earlier render.
  if (decision.gaveUp && !gaveUp) setGaveUp(true);

  useEffect(() => {
    if (decision.remember && userId) remember(userId);
  }, [decision.remember, userId, remember]);

  return gaveUp || decision.gaveUp ? "not-due" : decision.gate;
}

/**
 * The "Signed in on this phone" card's state (Cutover 4.6, #6564), for both
 * apps' `signed-in-card.tsx`: whether the card is owed to the viewer, this
 * device and another phone still signed in, and Sign it out, which tells
 * `onSignedOut` the old phone's label once it is out. The card itself only
 * draws.
 */
export function useSignedInCard(
  cardFor: string,
  viewerId: string | null,
  onSignedOut: (label: string) => void,
) {
  // Not while the app is a saved copy: the card says everything is here.
  const gateOpen = useGateOpen();
  const owed = gateOpen && viewerId === cardFor;
  const devices = useSignedInDevices({ enabled: owed });
  const signOut = useSignOutDevice();
  const [failed, setFailed] = useState(false);
  const list = owed ? devices.data : undefined;
  const here = thisDevice(list);
  const other = otherSignedInPhone(list);
  return {
    /** False until the gate opened, the viewer is known to be owed the card and the list is in. */
    ready: list !== undefined,
    here,
    other,
    failed,
    signingOut: signOut.isPending,
    signOutOther: () => {
      if (!other) return;
      setFailed(false);
      signOut.mutate(other.session_id, {
        onSuccess: () => onSignedOut(other.label),
        onError: () => setFailed(true),
      });
    },
  };
}
