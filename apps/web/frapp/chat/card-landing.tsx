"use client";

import {
  composerCardLanded,
  markComposerCardLanded,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { composerAnatomy, curve, motion } from "@repo/theme/tokens";
import { useEffect, useRef, type Ref } from "react";
import { cn } from "../ui/cn";
import { usePrefersReducedMotion } from "@repo/ui/web/reduced-motion";

const SETTLE = `cubic-bezier(${curve[motion.signature.curve].join(", ")})`;
const OUT = `cubic-bezier(${curve[motion.micro.curve].join(", ")})`;
const LANDING = composerAnatomy.landing;

/**
 * How what waits in the composer's box arrives (#8187), a card or a GIF: up
 * and a little past, to rest, over the first half of the signature beat,
 * with a ring in the chapter colour that fades over the whole of it. Under
 * reduced motion it only fades in. Each new card and each Update pops again
 * (`popKey`). Put `body` on what pops and `ring` on the {@link LandingRing}
 * inside it. The phone's twin: `apps/mobile/frapp/chat/card-landing.tsx`.
 */
export function useCardLanding(card: ComposerCard, popKey: string) {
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

/** The ring it lands with, in the chapter colour, fading out. */
export function LandingRing({
  ref,
  corner,
}: {
  ref: Ref<HTMLSpanElement>;
  /** The corner of what it goes round. */
  corner: "card" | "tile";
}) {
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn(
        "fr:pointer-events-none fr:absolute fr:-inset-px fr:opacity-hidden fr:ring-4 fr:ring-accent-subtle-bg fr:outline fr:outline-accent-border",
        corner === "card" ? "fr:rounded-group" : "fr:rounded-tile",
      )}
    />
  );
}
