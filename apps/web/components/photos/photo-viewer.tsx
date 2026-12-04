"use client";

import { useRef, type PointerEvent } from "react";
import {
  MediaViewer,
  VIEWER_BACKDROP_ATTRIBUTE,
  ViewerDownloadLink,
} from "@/components/shared/media-viewer";
import type { TilePhoto } from "./photo-tile";

/** How far a finger or a pointer travels sideways before it counts as a swipe. */
export const SWIPE_MIN_PX = 48;

/**
 * Which way a press that went from `start` to `end` steps: a mostly
 * sideways move of at least {@link SWIPE_MIN_PX}, leftward to the next photo
 * and rightward to the previous one, as iOS Photos and Google Photos swipe.
 * `null` for a tap or a mostly vertical move.
 */
export function swipeStep(
  start: { x: number; y: number },
  end: { x: number; y: number },
): -1 | 1 | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? 1 : -1;
}

/**
 * An album's photos full screen (`spec/behavior/photos.md` § Screens, "A
 * photo opens full screen and swipes to the next"): the shared
 * `MediaViewer` chat and Documents open in, bare and full size (rulebook § 2),
 * with its arrows and arrow keys stepping and wrapping, plus a swipe, and
 * Download beside the close. The
 * swipe surface fills the window under the viewer's own controls and counts
 * as its backdrop, so a tap beside the photo still closes it and a drag that
 * started there never does.
 */
export function PhotoViewer({
  photos,
  index,
  albumTitle,
  onIndex,
  onClose,
}: {
  photos: readonly (TilePhoto & { id: string })[];
  /** The open photo's position, or `null` when the viewer is closed. */
  index: number | null;
  albumTitle: string;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const total = photos.length;
  const photo = index === null ? undefined : photos[index];
  const step = (delta: -1 | 1) => {
    if (index === null || total < 2) return;
    onIndex((index + delta + total) % total);
  };

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    start.current = { x: event.clientX, y: event.clientY };
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const delta = swipeStep(from, { x: event.clientX, y: event.clientY });
    if (delta !== null) step(delta);
  }

  return (
    <MediaViewer
      open={photo !== undefined}
      onClose={onClose}
      label={albumTitle}
      description=""
      step={
        index === null
          ? undefined
          : { index, total, onStep: step, noun: "photo" }
      }
      // Download beside the close, as chat's viewer has it: the photo's
      // signed URL forces the save.
      actions={photo ? <ViewerDownloadLink href={photo.url} /> : null}
    >
      {photo ? (
        <div
          {...{ [VIEWER_BACKDROP_ATTRIBUTE]: "" }}
          data-testid="photo-swipe"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            start.current = null;
          }}
          // The browser keeps vertical panning; sideways is the swipe's.
          className="absolute inset-0 flex touch-pan-y select-none items-center justify-center p-4 sm:px-16 sm:py-14"
        >
          {/* The full photo at its natural size, capped by the window, as
              chat's viewer draws one. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={photo.id}
            src={photo.url}
            alt=""
            draggable={false}
            className="max-h-full max-w-full rounded-sm object-contain"
          />
        </div>
      ) : null}
    </MediaViewer>
  );
}
