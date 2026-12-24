"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  houseSpot,
  useScreenOnHouse,
  type HouseBehind,
  type HouseStage,
} from "@repo/hooks/house-behind";
import { HouseLink } from "@repo/house-scene/link";
import type { HouseEvent, HouseFrame, HouseView } from "@repo/house-scene/view";
import { motion, timing } from "@repo/theme/tokens";
import { cn } from "../ui/cn";
import { contentIsLoading } from "../ui/content-ready";
import { usePrefersReducedMotion } from "../ui/reduced-motion";
import { Wash } from "../ui/wash";
import { reportHouseFailure, reportHousePace } from "./house-report";

const HouseContext = createContext<HouseBehind | null>(null);
/** Whether the house is still over the app somebody has just come into. */
const OverAppContext = createContext(false);
/** Whether a step's words are over the house now, and how it says so. */
const WordsContext = createContext<{ up: boolean; say(up: boolean): void }>({
  up: false,
  say: () => undefined,
});

/**
 * The house behind the pages before the app, the web's twin of the phone's
 * `frapp/house/house.tsx`: one drawing for all of them, so going from one to
 * the next is a walk and not a new picture.
 *
 * Mounted by the new tree's layout, above every gate and shell, so it outlives
 * a page. The drawing is loaded when the first page asks for the house
 * (`useHouse`), and a page that doesn't has none of it.
 *
 * **Into the app.** Once no page stands on it, it goes over whatever comes
 * next until that has something to show, and then fades off it: someone who
 * has just come through the door never sees the app being put together.
 */
export function HouseProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState(false);
  const [inFront, setInFront] = useState(0);
  const [stage, setStage] = useState<HouseStage>("opening");
  const [standing, setStanding] = useState<string | null>(null);
  const [lifting, setLifting] = useState(false);
  const [wordsUp, setWordsUp] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [link] = useState(() => new HouseLink());

  const reduced = usePrefersReducedMotion();
  useEffect(() => link.move(reduced), [link, reduced]);

  const enter = useCallback(() => {
    setAsked(true);
    setInFront((count) => count + 1);
    return () => setInFront((count) => count - 1);
  }, []);

  useEffect(() => {
    if (!asked) return;
    let shut: (() => void) | null = () => link.closed();
    const lose = (reason: string) => {
      if (!shut) return;
      link.closed();
      reportHouseFailure(reason);
      setStage("gone");
    };
    const hear = (event: HouseEvent) => {
      switch (event.type) {
        case "settled":
          return setStanding(houseSpot(event));
        case "drawn":
          return setStage("up");
        case "pace":
          return reportHousePace(event);
        case "failed":
          return lose(event.message);
      }
    };
    import("@repo/house-scene")
      .then(({ HouseScene }) => {
        const drawing = canvas.current;
        if (!shut || !drawing) return;
        const scene = new HouseScene(drawing, hear, {
          family: getComputedStyle(drawing).fontFamily,
        });
        link.opened((commands) =>
          commands.forEach((command) => scene.send(command)),
        );
        const glance = ({ clientX, pointerType }: PointerEvent) => {
          if (pointerType === "mouse")
            scene.glance((clientX / window.innerWidth) * 2 - 1);
        };
        window.addEventListener("pointermove", glance, { passive: true });
        shut = () => {
          window.removeEventListener("pointermove", glance);
          link.closed();
          scene.stop();
        };
      })
      .catch((error: unknown) => lose(String(error)));
    return () => {
      shut?.();
      shut = null;
    };
  }, [asked, link]);

  const left = asked && inFront === 0;
  useEffect(() => {
    if (!left) return;
    const drop = () => {
      setAsked(false);
      setStage("opening");
      setStanding(null);
      setLifting(false);
    };
    // Nobody has seen it yet, or it can't be drawn: it hides nothing.
    if (stage !== "up") {
      const now = setTimeout(drop);
      return () => clearTimeout(now);
    }
    const longest = Date.now() + timing.houseStays;
    let gone: ReturnType<typeof setTimeout> | undefined;
    const look = setInterval(() => {
      if (contentIsLoading() && Date.now() < longest) return;
      clearInterval(look);
      setLifting(true);
      gone = setTimeout(drop, motion.context.duration);
    }, timing.houseLifts);
    return () => {
      clearInterval(look);
      clearTimeout(gone);
      setLifting(false);
    };
  }, [left, stage]);

  const house = useMemo(
    () => ({ link, stage, standing, enter }),
    [link, stage, standing, enter],
  );
  const words = useMemo(() => ({ up: wordsUp, say: setWordsUp }), [wordsUp]);

  return (
    <HouseContext.Provider value={house}>
      {inFront ? (
        <div
          aria-hidden="true"
          className="fr:pointer-events-none fr:fixed fr:inset-0 fr:bg-ground fr:font-sans"
        >
          {stage === "gone" ? <Wash /> : null}
        </div>
      ) : null}
      {asked && stage !== "gone" ? (
        <canvas
          ref={canvas}
          aria-hidden="true"
          className={cn(
            "fr:fixed fr:inset-0 fr:size-full fr:font-sans fr:transition-opacity fr:duration-context fr:motion-reduce:transition-none",
            stage === "up" && !lifting
              ? "fr:opacity-shown"
              : "fr:opacity-hidden",
            left ? "fr:z-house" : null,
            // While it is over the app, a press on it presses nothing.
            left && !lifting ? null : "fr:pointer-events-none",
          )}
        />
      ) : null}
      <OverAppContext value={left}>
        <WordsContext value={words}>{children}</WordsContext>
      </OverAppContext>
    </HouseContext.Provider>
  );
}

/** The house behind this page (`useScreenOnHouse`), while it is open. */
export function useHouse(view: HouseView | null, free: HouseFrame | null) {
  return useScreenOnHouse(useContext(HouseContext), true, view, free);
}

/**
 * Whether another step's words were up when this one came, so it takes their
 * place at once. Only the first words to come up over the house fade in.
 */
export function useWordsBefore(shown: boolean): boolean {
  const { up, say } = useContext(WordsContext);
  const [before] = useState(up);
  useEffect(() => {
    say(shown);
    return () => say(false);
  }, [say, shown]);
  return before;
}

/** Whether the house is still over the app, which opens nothing of its own yet. */
export function useHouseOverApp(): boolean {
  return useContext(OverAppContext);
}

/** Whether the drawing is up yet, or can't be here. */
export function useHouseStage(): HouseStage {
  return useContext(HouseContext)?.stage ?? "gone";
}

/**
 * Whether its door has been gone through, and its light is all there is to
 * see. Where there is no drawing there is no door to wait for.
 */
export function useThroughTheDoor(): boolean {
  const house = useContext(HouseContext);
  return house?.stage !== "up" || !!house.standing?.startsWith("through ");
}
