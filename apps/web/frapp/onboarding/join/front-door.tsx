"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { JOIN_WORDS } from "@repo/validation";
import { curve, motion, timing } from "@repo/theme/tokens";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(notify: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(REDUCE_QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () =>
      typeof window !== "undefined" &&
      !!window.matchMedia?.(REDUCE_QUERY).matches,
    () => true,
  );
}

/**
 * The front door (`M-Join` 4; the "Jordan joining" lane of `O-Paths`, 5):
 * close up, with your room lit beside it. After a short beat
 * (`timing.frontDoorBeat`) the door swings open by itself and warm light
 * floods the screen; Go inside skips the wait. It shows once per person
 * (`useFrontDoorPending`), never on a new phone or in a second chapter
 * (2026-12-01, 7:41 PM): `onOpen` records the walk-through, and `onInside`
 * goes on to the chapter once the light has filled the screen.
 *
 * Someone who asks for less motion sees the last frame still, the door open
 * and the light in, and the flow goes on after the same beat.
 */
export function FrontDoor({
  firstName,
  face,
  onOpen,
  onInside,
}: {
  firstName: string | null;
  face: { name: string | null; photo: string | null };
  /** The door opened: record it, once. */
  onOpen: () => void;
  /** The light has filled the screen: go to the chapter. */
  onInside: () => void;
}) {
  const reduced = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);
  const leaf = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  // The parent's callbacks live in refs so a parent re-render (the door
  // flag being written, the profile cache updating) never restarts the
  // swing or the timer.
  const onOpenRef = useRef(onOpen);
  const onInsideRef = useRef(onInside);
  useEffect(() => {
    onOpenRef.current = onOpen;
    onInsideRef.current = onInside;
  });

  const openDoor = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    setOpen(true);
    onOpenRef.current();
  }, []);

  // Opens by itself after the beat.
  useEffect(() => {
    const timer = window.setTimeout(openDoor, timing.frontDoorBeat);
    return () => window.clearTimeout(timer);
  }, [openDoor]);

  // The swing and the light, then inside.
  useEffect(() => {
    if (!open) return;
    const settle = `cubic-bezier(${curve.settle.join(", ")})`;
    const animations: Animation[] = [];
    if (!reduced && typeof leaf.current?.animate === "function") {
      animations.push(
        leaf.current.animate(
          [
            { transform: "perspective(600px) rotateY(0deg)" },
            { transform: "perspective(600px) rotateY(-78deg)" },
          ],
          {
            duration: motion.signature.duration,
            easing: settle,
            fill: "forwards",
          },
        ),
      );
      if (light.current) {
        animations.push(
          light.current.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: motion.signature.duration,
            delay: motion.context.duration,
            easing: settle,
            fill: "both",
          }),
        );
      }
    }
    const wait = reduced
      ? timing.frontDoorBeat
      : motion.context.duration + motion.signature.duration;
    const timer = window.setTimeout(() => onInsideRef.current(), wait);
    return () => {
      window.clearTimeout(timer);
      for (const animation of animations) animation.cancel();
    };
  }, [open, reduced]);

  // Reduced motion: the last frame, still.
  const still = open && reduced;
  return (
    <div className="fr:relative fr:flex fr:flex-1 fr:flex-col fr:items-center fr:justify-center fr:gap-8 fr:overflow-hidden">
      <h1 className="fr:m-0 fr:text-display fr:text-text">
        {JOIN_WORDS.doorTitle(firstName)}
      </h1>
      <div aria-hidden="true" className="fr:flex fr:items-end fr:gap-6">
        <div
          data-front-door={open ? "open" : "shut"}
          className="fr:relative fr:h-qr-code fr:w-photo fr:overflow-hidden fr:rounded-t-sheet fr:border fr:border-b-0 fr:border-house-door-edge fr:bg-house-lit-core fr:shadow-door-glow"
        >
          <div
            ref={leaf}
            className={
              still
                ? "fr:absolute fr:inset-0 fr:origin-left fr:opacity-hidden"
                : "fr:absolute fr:inset-0 fr:origin-left fr:bg-linear-to-b fr:from-house-door-top fr:to-house-door-bottom"
            }
          />
        </div>
        <div className="fr:grid fr:size-photo fr:place-items-center fr:rounded-sheet fr:border fr:border-accent-primary fr:bg-radial fr:from-house-lit-core fr:to-house-lit fr:shadow-room-glow">
          <Face name={face.name} src={face.photo} size="large" />
        </div>
      </div>
      <Button variant="main" onClick={openDoor} disabled={open}>
        {JOIN_WORDS.goInside}
      </Button>
      <div
        ref={light}
        aria-hidden="true"
        className={
          still
            ? "fr:pointer-events-none fr:absolute fr:inset-0 fr:bg-house-glow"
            : "fr:pointer-events-none fr:absolute fr:inset-0 fr:bg-house-glow fr:opacity-hidden"
        }
      />
    </div>
  );
}
