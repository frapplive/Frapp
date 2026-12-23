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
import { cn } from "../ui/cn";
import { usePrefersReducedMotion } from "../ui/reduced-motion";
import { Wash } from "../ui/wash";
import { reportHouseFailure, reportHousePace } from "./house-report";

const HouseContext = createContext<HouseBehind | null>(null);

/**
 * The house behind the pages before the app, the web's twin of the phone's
 * `frapp/house/house.tsx`: one drawing for all of them, so going from one to
 * the next is a walk and not a new picture.
 *
 * Mounted by the pages' layout, above the gate, so it outlives a page. The
 * drawing is loaded when the first page asks for the house (`useHouse`), and
 * a page that doesn't has none of it.
 */
export function HouseProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState(false);
  const [inFront, setInFront] = useState(0);
  const [stage, setStage] = useState<HouseStage>("opening");
  const [standing, setStanding] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [link] = useState(() => new HouseLink());

  const reduced = usePrefersReducedMotion();
  useEffect(() => link.move(reduced), [link, reduced]);
  useEffect(() => link.pause(inFront === 0), [link, inFront]);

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

  const shown = stage === "up" && inFront > 0;
  const house = useMemo(
    () => ({ link, stage, standing, enter }),
    [link, stage, standing, enter],
  );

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
            "fr:pointer-events-none fr:fixed fr:inset-0 fr:size-full fr:font-sans fr:transition-opacity fr:duration-context fr:motion-reduce:transition-none",
            shown ? "fr:opacity-shown" : "fr:opacity-hidden",
          )}
        />
      ) : null}
      {children}
    </HouseContext.Provider>
  );
}

/** The house behind this page (`useScreenOnHouse`), while it is open. */
export function useHouse(view: HouseView, free: HouseFrame | null) {
  return useScreenOnHouse(useContext(HouseContext), true, view, free);
}

/** Whether the drawing is up yet, or can't be here. */
export function useHouseStage(): HouseStage {
  return useContext(HouseContext)?.stage ?? "gone";
}
