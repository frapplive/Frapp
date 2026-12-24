"use client";

import { useEffect, useState } from "react";
import type { HouseStage } from "@repo/hooks/house-behind";
import { timing } from "@repo/theme/tokens";

/** Set as the page leaves for Apple or Google. */
const LEFT = "frapp:left-to-sign-in";

/** The page is leaving for Apple or Google, whose return walks in. */
export function leaveForProvider() {
  try {
    sessionStorage.setItem(LEFT, String(Date.now()));
  } catch {
    // Storage is off: the return opens in the room, without the walk.
  }
}

/**
 * Whether you are still on the street: back from Apple or Google, which left
 * from there, so the first room you come to is walked into. A code by email
 * never leaves the page, and walks in from where it stands.
 */
export function useWalkIn(inRoom: boolean, house: HouseStage): boolean {
  const [outside, setOutside] = useState(() => inRoom && justLeft());
  useEffect(() => {
    if (!inRoom) return;
    try {
      sessionStorage.removeItem(LEFT);
    } catch {
      // Nothing was kept.
    }
  }, [inRoom]);
  useEffect(() => {
    if (!outside) return;
    const timer = setTimeout(
      () => setOutside(false),
      house === "opening" ? timing.streetDrawn : 0,
    );
    return () => clearTimeout(timer);
  }, [outside, house]);
  return outside;
}

/** Back from Apple or Google, and not walked in yet. */
export function justLeft(): boolean {
  try {
    const at = Number(sessionStorage.getItem(LEFT));
    return Date.now() - at < timing.providerReturns;
  } catch {
    return false;
  }
}
