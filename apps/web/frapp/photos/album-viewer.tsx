"use client";

import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { gesture } from "@repo/theme/tokens";
import type { AlbumPhoto } from "@repo/hooks";
import { CONTROL_WORDS, MESSAGE_WORDS, PHOTOS_COPY } from "@repo/validation";
import { IconButton, IconLink } from "../ui/icon-button";
import { Viewer, ViewerClose } from "../ui/viewer";

/**
 * Which way a press that went from `start` to `end` steps: a mostly
 * sideways move of at least `gesture.swipe`, leftward to the next photo
 * and rightward to the previous one, as iOS Photos and Google Photos swipe.
 * `null` for a tap or a mostly vertical move.
 */
export function swipeStep(
  start: { x: number; y: number },
  end: { x: number; y: number },
): -1 | 1 | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < gesture.swipe || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? 1 : -1;
}

/** Marks an album's photo tile with its id, so closing can find it. */
export const ALBUM_TILE_ATTRIBUTE = "data-album-photo";

/**
 * An album's photos opened large (`spec/behavior/photos.md` § Screens, "A
 * photo opens full screen and swipes to the next"), on the new tree's
 * `Viewer`, as chat's photo viewer is (R15Messages): the album's name and
 * which one of how many in the top bar, Download and the close at its edge,
 * arrows at the sides that wrap at the ends, the arrow keys and a swipe.
 * Chat's viewer is typed to a message's attachment and draws its sender and
 * its strip of thumbnails, neither of which an album of a hundred photos
 * has, so the album composes the same frame here rather than bending it.
 *
 * Download is a link to the photo's signed URL, which the server sends with
 * `Content-Disposition: attachment`; its word is `PHOTOS_COPY.download`, as
 * on every photo viewer on web (#6770). Closing gives the focus back to the
 * tile of the photo it was showing.
 */
export function AlbumViewer({
  photos,
  index,
  albumTitle,
  onIndex,
  onClose,
}: {
  photos: readonly AlbumPhoto[];
  /** The open photo's place, or `null` while the viewer is closed. */
  index: number | null;
  albumTitle: string;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const total = photos.length;
  const photo = index === null ? undefined : photos[index];
  // What it showed last, for closing: by then nothing is open.
  const shown = useRef<string | null>(null);
  const showing = photo?.id ?? null;
  useEffect(() => {
    if (showing) shown.current = showing;
  }, [showing]);

  function step(delta: -1 | 1) {
    if (index === null || total < 2) return;
    onIndex((index + delta + total) % total);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    }
  }

  function onPointerUp(event: PointerEvent) {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const delta = swipeStep(from, { x: event.clientX, y: event.clientY });
    if (delta !== null) step(delta);
  }

  return (
    <Viewer
      open={photo !== undefined}
      onClose={onClose}
      label={albumTitle}
      onKeyDown={onKeyDown}
      returnFocus={() =>
        shown.current
          ? document.querySelector<HTMLElement>(
              `[${ALBUM_TILE_ATTRIBUTE}="${shown.current}"]`,
            )
          : null
      }
    >
      {photo && index !== null ? (
        <>
          <header className="fr:flex fr:shrink-0 fr:items-center fr:gap-3 fr:pt-3.5 fr:pr-3.5 fr:pl-5">
            <div className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold">
              {albumTitle}
            </div>
            {total > 1 ? (
              <span className="fr:mr-2 fr:text-meta fr:text-text-muted fr:tabular-nums">
                {MESSAGE_WORDS.photoPlace(index + 1, total)}
              </span>
            ) : null}
            <IconLink label={PHOTOS_COPY.download} href={photo.url}>
              <Download aria-hidden="true" />
            </IconLink>
            <ViewerClose asChild>
              <IconButton label={CONTROL_WORDS.close}>
                <X aria-hidden="true" />
              </IconButton>
            </ViewerClose>
          </header>
          <div className="fr:flex fr:min-h-0 fr:flex-1 fr:items-center fr:gap-4.5 fr:px-4.5 fr:py-3.5">
            {total > 1 ? (
              <IconButton
                label={MESSAGE_WORDS.previousPhoto}
                onClick={() => step(-1)}
              >
                <ChevronLeft aria-hidden="true" />
              </IconButton>
            ) : null}
            <div
              data-testid="album-photo-swipe"
              onPointerDown={(event) => {
                start.current = { x: event.clientX, y: event.clientY };
              }}
              onPointerUp={onPointerUp}
              onPointerCancel={() => {
                start.current = null;
              }}
              // The browser keeps vertical panning; sideways is the swipe's.
              className="fr:flex fr:size-full fr:min-w-0 fr:touch-pan-y fr:items-center fr:justify-center fr:select-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL that expires within the hour; Next's optimiser would cache it past that and drop its signature. */}
              <img
                key={photo.id}
                src={photo.url}
                alt={MESSAGE_WORDS.showPhoto(index + 1, total)}
                draggable={false}
                className="fr:block fr:max-h-full fr:max-w-full fr:rounded-tile fr:object-contain"
              />
            </div>
            {total > 1 ? (
              <IconButton
                label={MESSAGE_WORDS.nextPhoto}
                onClick={() => step(1)}
              >
                <ChevronRight aria-hidden="true" />
              </IconButton>
            ) : null}
          </div>
        </>
      ) : null}
    </Viewer>
  );
}
