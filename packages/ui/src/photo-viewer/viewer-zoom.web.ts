import { zoom as limits } from "@repo/theme/tokens";
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  aimAt,
  settle,
  type Size,
  UNZOOMED,
  zoomAbout,
  type ZoomState,
} from "../zoom-photo/zoom-photo.model";

/** Where across a box a pointer is, 0 to 1 each way: its middle, if unknown. */
export function across(
  box: HTMLElement | null,
  { clientX, clientY }: { clientX: number; clientY: number },
): At {
  const rect = box?.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) return [0.5, 0.5];
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return [
    clamp((clientX - rect.left) / rect.width),
    clamp((clientY - rect.top) / rect.height),
  ];
}

/** A pointer's place across the stage, 0 to 1 each way. */
type At = readonly [number, number];
type Held = {
  /** The photo it was set on. */
  id: string | null;
  zoom: ZoomState;
  /** Where the mouse last put it; none once a finger has moved it. */
  at: At | null;
};
type Change = (now: Held, stage: Size, content: Size) => Omit<Held, "id">;

const FITTED: Omit<Held, "id"> = { zoom: UNZOOMED, at: null };
const atPointer =
  (at: At, scaleOf: (now: number) => number): Change =>
  ({ zoom }, stage, content) => ({
    zoom: aimAt(scaleOf(zoom.scale), at, stage, content),
    at,
  });

/**
 * How far in the photo shown is, and which part of it. It belongs to the
 * photo it was set on, so each one opens fitted, a photo opened again too, and
 * a window that changes size fits it. A trackpad's pinch over the stage zooms
 * at the pointer. With no photo drawn (a video, one still coming, one that
 * couldn't load) nothing zooms.
 */
export function useViewerZoom({
  showing,
  stage,
  photoRef,
}: {
  /** The id of the photo shown. */
  showing: string | null;
  /** What the photo is in, once it is drawn. */
  stage: HTMLElement | null;
  photoRef: RefObject<HTMLImageElement | null>;
}) {
  const [held, setHeld] = useState<Held>({ id: showing, ...FITTED });
  if (held.id !== showing) setHeld({ id: showing, ...FITTED });

  const change = useCallback(
    (next: Change) =>
      setHeld((now) => {
        const photo = photoRef.current;
        if (!photo || !stage) return { id: now.id, ...FITTED };
        const box = { width: stage.clientWidth, height: stage.clientHeight };
        const content = {
          width: photo.offsetWidth,
          height: photo.offsetHeight,
        };
        return { id: now.id, ...next(now, box, content) };
      }),
    [stage, photoRef],
  );

  const moves = useMemo(
    () => ({
      fit: () => change(() => FITTED),
      /**
       * In or out where the mouse is, so nothing jumps as it next moves, or
       * about the middle of what a finger left showing.
       */
      by: (factor: number) =>
        change((now, box, content) =>
          now.at
            ? atPointer(now.at, (scale) => scale * factor)(now, box, content)
            : {
                zoom: settle(zoomAbout(now.zoom, factor, 0, 0), box, content),
                at: null,
              },
        ),
      /** To this far in, showing the part the pointer is at. */
      to: (scale: number, at: At) => change(atPointer(at, () => scale)),
      /** The part the pointer is at, as far in as it is. */
      look: (at: At) => change(atPointer(at, (scale) => scale)),
      /** Along with a finger. */
      drag: (dx: number, dy: number) =>
        change(({ zoom }, box, content) => ({
          zoom: settle(
            { ...zoom, x: zoom.x + dx, y: zoom.y + dy },
            box,
            content,
          ),
          at: null,
        })),
    }),
    [change],
  );

  useEffect(() => {
    if (showing === null) return;
    window.addEventListener("resize", moves.fit);
    return () => window.removeEventListener("resize", moves.fit);
  }, [showing, moves]);

  // A pinch comes as a wheel with Ctrl. React's own wheel is passive, so it
  // can't keep the browser from zooming the page.
  useEffect(() => {
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      change(
        atPointer(
          across(stage, event),
          (scale) => scale * Math.exp(-event.deltaY * limits.wheel),
        ),
      );
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [stage, change]);

  return [held.id === showing ? held.zoom : UNZOOMED, moves] as const;
}
