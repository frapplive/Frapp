"use client";

import { useEffect, useRef, type ComponentPropsWithRef } from "react";
import { curve, motion } from "@repo/theme/tokens";
import { usePrefersReducedMotion } from "../ui/reduced-motion";

/** How far under its place a part starts before it fades up into it. */
const RISE = "translateY(0.5rem)";

/**
 * One part of an onboarding screen that arrives after the screen has (#8311):
 * a post in the first screen's picture, a row of the chapter being set up.
 * It fades up into the place it keeps, so nothing that has already arrived
 * moves, `delay` milliseconds after it is drawn. Someone who asks for less
 * motion sees it in place from the start.
 */
export function Arriving({
  delay = 0,
  ...props
}: { delay?: number } & ComponentPropsWithRef<"div">) {
  const reduce = usePrefersReducedMotion();
  const part = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = part.current;
    if (reduce || !node || typeof node.animate !== "function") return;
    // Filled backwards, so the part is clear until its turn comes.
    const arriving = node.animate(
      [
        { opacity: 0, transform: RISE },
        { opacity: 1, transform: "translateY(0)" },
      ],
      {
        duration: motion.context.duration,
        delay,
        easing: `cubic-bezier(${curve.settle.join(", ")})`,
        fill: "backwards",
      },
    );
    return () => arriving.cancel();
  }, [reduce, delay]);
  return <div ref={part} {...props} />;
}
