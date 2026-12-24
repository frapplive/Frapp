"use client";

import { useEffect, useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta } from "../../lib/posthog/events";

/** True when the visitor asked for less motion; scenes then show their end state. */
export function prefersStill(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Starts a scene the first time 20% of it is on screen, or it fills 20% of the
 * screen (or at once, for reduced motion or a browser without
 * IntersectionObserver).
 */
export function useSeen<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [run, setRun] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersStill() || !("IntersectionObserver" in window)) {
      // After the first paint, as the observer would: the server markup and
      // the first client render agree on "not started".
      const t = window.setTimeout(() => setRun(true), 0);
      return () => window.clearTimeout(t);
    }
    // Starts once 20% of the scene is on screen, or once it fills 20% of the
    // screen: a scene taller than the screen (the phone Minutes card is about
    // 960px) never shows much of itself on the first screen, and sat blank.
    const seen = (e: IntersectionObserverEntry) => {
      if (!e.isIntersecting) return false;
      const screen = e.rootBounds?.height ?? window.innerHeight;
      return e.intersectionRect.height >= 0.2 * Math.min(e.boundingClientRect.height, screen);
    };
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some(seen)) {
          io.disconnect();
          setRun(true);
        }
      },
      { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, run];
}

/**
 * Runs `steps` in order once `run` turns true, each after its delay in ms.
 * Reduced motion runs them all at once. Timers are cleared on unmount. The
 * steps are read once: a scene's timeline never changes while it plays.
 */
export function useSequence(run: boolean, steps: [number, () => void][]): void {
  const [timeline] = useState(steps);
  useEffect(() => {
    if (!run) return;
    const still = prefersStill();
    const timers = timeline.map(([ms, fn]) => window.setTimeout(fn, still ? 0 : ms));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [run, timeline]);
}

/**
 * Cycles `0..count-1` every `every` ms while running, until the visitor picks
 * one. Only their pick is recorded, as `cta`.
 */
export function usePicker(run: boolean, count: number, every: number, cta: LandingCta) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    if (!run || picked || prefersStill()) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % count), every);
    return () => window.clearInterval(t);
  }, [run, picked, count, every]);
  return {
    index,
    pick: (n: number) => {
      captureLandingCta(cta, "scene");
      setPicked(true);
      setIndex(n);
    },
  };
}
