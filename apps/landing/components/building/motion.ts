"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** True when the visitor asked for less motion; scenes then show their end state. */
export function prefersStill(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

const scrolling = (): ScrollBehavior => (prefersStill() ? "auto" : "smooth");

/** Scrolls the page until `el` is on screen: no further than it takes, unless `block` says where on the screen. */
export function bringIntoView(
  el: Element | null | undefined,
  block: ScrollLogicalPosition = "nearest",
): void {
  el?.scrollIntoView({ block, behavior: scrolling() });
}

/** Scrolls the page `down` by that much. */
export function scrollDown(down: number): void {
  window.scrollBy({ top: down, behavior: scrolling() });
}

/**
 * Starts a scene the first time 20% of it is on screen, or it fills 20% of the
 * screen (or at once, for reduced motion or a browser without
 * IntersectionObserver).
 */
export function useSeen<T extends Element>(): [
  React.RefObject<T | null>,
  boolean,
] {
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
    // screen: a scene taller than the screen never shows much of itself on the
    // first one, and sat blank.
    const seen = (e: IntersectionObserverEntry) => {
      if (!e.isIntersecting) return false;
      const screen = e.rootBounds?.height ?? window.innerHeight;
      return (
        e.intersectionRect.height >=
        0.2 * Math.min(e.boundingClientRect.height, screen)
      );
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
  useEffect(() => (run ? setOff(timeline) : undefined), [run, timeline]);
}

/** Runs each step after its delay, and gives back what calls the rest off. */
function setOff(steps: readonly [number, () => void][]) {
  const still = prefersStill();
  const timers = steps.map(([ms, fn]) => window.setTimeout(fn, still ? 0 : ms));
  return () => timers.forEach((t) => window.clearTimeout(t));
}

/** How long a button is seen to go in, when a scene presses it by itself. */
const GOING_IN = 480;

/**
 * A scene's first press, which it makes by itself once `share` of what has its
 * `ref` has been on screen for `wait` ms. One that makes more has a wait for
 * each, from the press before. The button goes in first (`goingIn`), unless the
 * scene has none to show (`goesIn`). Scrolling on puts it off until they're
 * back, and it never comes once a visitor has pressed or focused something in
 * the scene (`stop`). `wait` and `press` are read once, like the steps of
 * `useSequence`. A scene drawn twice, for wide screens and for phones, puts the
 * `ref` on both. All of something is a `share` of 0.95: browsers round 1 down
 * as it moves.
 */
export function useFirstPress(
  {
    share,
    wait,
    goesIn = true,
  }: { share: number; wait: number | readonly number[]; goesIn?: boolean },
  press: () => void,
) {
  const [drawn] = useState(() => new Set<Element>());
  const ref = useCallback(
    (el: Element | null) => {
      if (!el) return;
      drawn.add(el);
      return () => {
        drawn.delete(el);
      };
    },
    [drawn],
  );
  const [scene] = useState({ waits: [wait].flat(), press });
  const [made, setMade] = useState(0);
  const [now, setNow] = useState<"away" | "watched" | "going in" | "over">(
    "away",
  );
  useEffect(() => {
    const watch = (enough: boolean) =>
      setNow((was) => (was === "over" ? was : enough ? "watched" : "away"));
    if (prefersStill() || !("IntersectionObserver" in window)) {
      const t = window.setTimeout(() => watch(true), 0);
      return () => window.clearTimeout(t);
    }
    const enough = new Set<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries)
          if (intersectionRatio >= share) enough.add(target);
          else enough.delete(target);
        watch(enough.size > 0);
      },
      { threshold: share },
    );
    drawn.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [drawn, share]);
  const watching = now === "watched" || now === "going in";
  useEffect(() => {
    if (!watching) return;
    const { waits, press } = scene;
    const pressAt = waits[made]! + (goesIn ? GOING_IN : 0);
    const goIn: [number, () => void] = [waits[made]!, () => setNow("going in")];
    return setOff([
      ...(goesIn ? [goIn] : []),
      [
        pressAt,
        () => {
          setNow(made + 1 < waits.length ? "watched" : "over");
          setMade(made + 1);
          press();
        },
      ],
    ]);
  }, [watching, made, scene, goesIn]);
  return { ref, goingIn: now === "going in", stop: () => setNow("over") };
}
