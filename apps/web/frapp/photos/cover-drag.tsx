"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import type { AlbumPhoto, CoverFocus } from "@repo/hooks";
import {
  coverDragAxis,
  coverFocusAfterDrag,
  coverFocusAfterStep,
  coverRoom,
} from "@repo/hooks/album-look";
import { size } from "@repo/theme/tokens";
import { PHOTOS_COPY } from "@repo/validation";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { FOCUS_INSIDE_CLASS } from "../ui/focus";
import { S } from "../ui/symbol";
import { AlbumImage, heldAt } from "./photo-square";

/** How far an arrow key moves the cover, of all it can move. */
const STEP = 5;

/** The way each arrow key slides the photo under its frame. */
const ARROWS: Readonly<
  Record<string, { axis: "x" | "y"; by: number } | undefined>
> = {
  ArrowLeft: { axis: "x", by: STEP },
  ArrowRight: { axis: "x", by: -STEP },
  ArrowUp: { axis: "y", by: STEP },
  ArrowDown: { axis: "y", by: -STEP },
};

/**
 * A photo about to be the album's cover, dragged to the part of it to hold in
 * view, as the phone's `cover-drag.tsx` and as Notion's and Facebook's covers
 * are repositioned: it fills the cover's place and slides under the pointer
 * the one way it runs past it, or with the arrow keys. `onMoved` is told where
 * it rests. A photo that fits the cover has nothing to drag.
 */
export function CoverDrag({
  photo,
  focus,
  onMoved,
  onLeave,
}: {
  photo: AlbumPhoto;
  focus: CoverFocus;
  onMoved: (focus: CoverFocus) => void;
  /** Escape. */
  onLeave: () => void;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>("border");
  const image = useRef<HTMLImageElement | null>(null);
  // An older photo's size is known once it has loaded.
  const [loaded, setLoaded] = useState({ width: 0, height: 0 });
  const natural =
    photo.width && photo.height
      ? { width: photo.width, height: photo.height }
      : loaded;
  const room = coverRoom(natural, {
    width: width ?? 0,
    height: size.albumCover,
  });
  const axis = coverDragAxis(room);
  const [held, setHeld] = useState(false);
  const press = useRef<{ x: number; y: number; from: CoverFocus } | null>(null);
  const draggable = axis !== null;
  useEffect(() => {
    if (draggable) ref.current?.focus({ preventScroll: true });
  }, [draggable, ref]);

  /** Where the pointer has slid it to, or null when it isn't held. */
  function slidTo(event: PointerEvent): CoverFocus | null {
    if (!press.current) return null;
    const { x, y, from } = press.current;
    return coverFocusAfterDrag({
      from,
      moved: { x: event.clientX - x, y: event.clientY - y },
      room,
    });
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    press.current = { x: event.clientX, y: event.clientY, from: focus };
    setHeld(true);
  }
  function onPointerMove(event: PointerEvent) {
    const next = slidTo(event);
    // Slid by hand while it is held: the page draws once, when it rests.
    if (next && image.current) Object.assign(image.current.style, heldAt(next));
  }
  function onPointerEnd(event: PointerEvent) {
    const next = slidTo(event);
    press.current = null;
    setHeld(false);
    if (next) onMoved(next);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onLeave();
      return;
    }
    const step = ARROWS[event.key];
    if (!step || step.axis !== axis) return;
    event.preventDefault();
    onMoved(coverFocusAfterStep(focus, step.axis, step.by));
  }

  return (
    <div
      ref={ref}
      data-testid="cover-drag"
      {...(axis
        ? {
            role: "slider",
            tabIndex: 0,
            "aria-label": PHOTOS_COPY.dragCover,
            "aria-orientation":
              axis === "x" ? ("horizontal" as const) : ("vertical" as const),
            "aria-valuemin": 0,
            "aria-valuemax": 100,
            "aria-valuenow": Math.round(focus[axis]),
            onPointerDown,
            onPointerMove,
            onPointerUp: onPointerEnd,
            onPointerCancel: onPointerEnd,
            onKeyDown,
          }
        : {})}
      className={cn(
        "fr:absolute fr:inset-0 fr:select-none",
        axis && "fr:cursor-grab fr:touch-none fr:active:cursor-grabbing",
        FOCUS_INSIDE_CLASS,
      )}
    >
      <AlbumImage
        key={photo.id}
        ref={image}
        photo={photo}
        focus={focus}
        full
        onNaturalSize={(across, down) =>
          setLoaded({ width: across, height: down })
        }
      />
      {axis ? (
        <span
          aria-hidden="true"
          className={cn(
            "fr:pointer-events-none fr:absolute fr:inset-0 fr:grid fr:place-items-center fr:transition-opacity fr:duration-standard",
            held ? "fr:opacity-hidden" : "fr:opacity-shown",
          )}
        >
          <span className="fr:flex fr:h-touch fr:items-center fr:gap-2 fr:rounded-full fr:bg-scrim fr:px-4.5 fr:text-label fr:font-semibold fr:text-text">
            {axis === "x" ? (
              <S.dragAcross className="fr:size-icon" />
            ) : (
              <S.dragUpDown className="fr:size-icon" />
            )}
            {PHOTOS_COPY.dragCover}
          </span>
        </span>
      ) : null}
    </div>
  );
}
