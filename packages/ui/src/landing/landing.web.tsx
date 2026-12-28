"use client";

import {
  composerCardLanded,
  markComposerCardLanded,
} from "@repo/chat-core/composer-card";
import { composerAnatomy, curve, motion } from "@repo/theme/tokens";
import { type RefObject, useEffect, useRef } from "react";
import { webLook } from "../look/web";
import { usePrefersReducedMotion } from "../reduced-motion/reduced-motion.web";
import type { LandingLook } from "./landing.look";
import type { LandingAround, Lands } from "./landing.model";

const uiClass = webLook<LandingLook>("landing");

const SETTLE = `cubic-bezier(${curve[motion.signature.curve].join(", ")})`;
const OUT = `cubic-bezier(${curve[motion.micro.curve].join(", ")})`;
const LANDING = composerAnatomy.landing;

/**
 * How what waits in the message box arrives (#8187), a card or a GIF: up and
 * a little past, to rest, over the first half of the signature beat, with a
 * ring in the chapter's color that fades over the whole of it. Under reduced
 * motion it only fades in. Put `body` on what pops and `ring` on the
 * {@link LandingRing} inside it.
 */
export function useLanding({ card, popKey }: Lands) {
  const body = useRef<HTMLDivElement | null>(null);
  const ring = useRef<HTMLSpanElement | null>(null);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const node = body.current;
    if (!node || typeof node.animate !== "function") return;
    // Only its arrival pops: a card already waiting shows as it is.
    if (composerCardLanded(card)) return;
    const landed = window.setTimeout(() => markComposerCardLanded(card), 0);
    if (reduced) {
      const fade = node.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: motion.micro.duration,
        easing: OUT,
      });
      return () => {
        window.clearTimeout(landed);
        fade.cancel();
      };
    }
    const pop = node.animate(
      [
        { transform: `scale(${LANDING.from})`, opacity: 0 },
        {
          transform: `scale(${LANDING.past})`,
          opacity: 1,
          offset: LANDING.step,
        },
        { transform: "scale(1)", offset: LANDING.step * 2 },
        { transform: "scale(1)" },
      ],
      { duration: motion.signature.duration, easing: SETTLE },
    );
    const glow = ring.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: motion.signature.duration,
      easing: SETTLE,
      fill: "forwards",
    });
    return () => {
      window.clearTimeout(landed);
      pop.cancel();
      glow?.cancel();
    };
  }, [card, popKey, reduced]);
  return { body, ring };
}

/** The ring it lands with, just outside its edge. */
export function LandingRing({
  ringRef,
  around,
}: {
  ringRef: RefObject<HTMLSpanElement | null>;
  around: LandingAround;
}) {
  return (
    <span
      ref={ringRef}
      aria-hidden="true"
      className={uiClass(
        "ring",
        { around },
        "fr:pointer-events-none fr:-inset-0.5 fr:opacity-hidden",
      )}
    />
  );
}
