"use client";

import { useSyncExternalStore } from "react";
import { size } from "@repo/theme/tokens";

/** Taller than a hardware keyboard's bar of shortcuts, and shorter than any keyboard. */
const KEYBOARD_AT_LEAST = 120;
/** The narrowest phones, where the words over a field are what gives way. */
const NARROW = 350;

export type Seen = {
  /** The part of the window that can be seen, from the window's top. */
  top: number;
  height: number;
  /** What lies under it: a phone's keyboard, or nothing. */
  under: number;
  keyboard: boolean;
  /** Room for the words beside the house, instead of under it. */
  beside: boolean;
  narrow: boolean;
};

/**
 * How much of the window there is to use, kept as it changes. A phone's
 * browser doesn't resize the page for its keyboard, it covers the page and
 * slides it, so a page that measures only the window has its field under the
 * keyboard, or left hanging above it. The visual viewport is what is left.
 *
 * Pinched in to read, that is a small part of the page and not a keyboard, so
 * the page stays as it is.
 */
export function useSeen(): Seen {
  return JSON.parse(
    useSyncExternalStore(subscribe, seenNow, () => ON_THE_SERVER),
  ) as Seen;
}

function subscribe(changed: () => void): () => void {
  const seen = window.visualViewport;
  window.addEventListener("resize", changed);
  seen?.addEventListener("resize", changed);
  seen?.addEventListener("scroll", changed);
  return () => {
    window.removeEventListener("resize", changed);
    seen?.removeEventListener("resize", changed);
    seen?.removeEventListener("scroll", changed);
  };
}

function seenNow(): string {
  const { innerWidth, innerHeight, visualViewport } = window;
  const whole = !visualViewport || visualViewport.scale > 1.01;
  const top = whole ? 0 : Math.max(0, Math.round(visualViewport.offsetTop));
  const height = whole
    ? innerHeight
    : Math.min(innerHeight, Math.round(visualViewport.height));
  const under = Math.max(0, innerHeight - top - height);
  return JSON.stringify({
    top,
    height,
    under,
    keyboard: innerHeight - height >= KEYBOARD_AT_LEAST,
    beside: innerWidth >= size.windowRail && innerWidth > innerHeight,
    narrow: innerWidth <= NARROW,
  } satisfies Seen);
}

/** These pages draw only in the browser (`StandaloneGate`). */
const ON_THE_SERVER = JSON.stringify({
  top: 0,
  height: 0,
  under: 0,
  keyboard: false,
  beside: true,
  narrow: false,
} satisfies Seen);
