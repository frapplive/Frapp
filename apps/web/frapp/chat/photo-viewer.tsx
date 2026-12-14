"use client";

import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { formatDayTime, formatTimestampFull } from "@repo/formatting";
import type { MessageAttachment } from "@repo/hooks";
import { CONTROL_WORDS, MESSAGE_WORDS, PHOTOS_COPY } from "@repo/validation";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { IconButton, IconLink } from "../ui/icon-button";
import { Viewer, ViewerClose } from "../ui/viewer";
import type { RowKit } from "./row-kit";

/** Marks a message's photo tile with its id, so closing can find it. */
export const PHOTO_TILE_ATTRIBUTE = "data-photo-tile";

/** Who sent the photos, as the message row draws them. */
export type PhotoSender = ReturnType<RowKit["authorOf"]>;

/**
 * A message's photos opened large (R15Messages, "A photo opened large"):
 * over the whole window, who sent it and when, which one of how many,
 * Download and the close in the top bar, arrows at the sides, and the others
 * as thumbnails underneath. No zoom, video or reply (the board's note 6).
 *
 * Download is a link to the photo's signed URL, which the server sends with
 * `Content-Disposition: attachment`, so following it saves the photo. Its
 * word is `PHOTOS_COPY.download`, for every photo viewer on web (#6770).
 * The photo itself is a plain `<img>` of that URL: an image element never
 * runs a response as a page, and Next's optimiser would drop the signature.
 *
 * The arrows and the arrow keys wrap at the ends, so a press never greys the
 * control it was made on. `photos` comes from the message's attachments
 * query, so a refetch that mints new signed URLs reaches the viewer as it
 * is; a photo that drops out of the list closes it.
 */
export function PhotoViewer({
  photos,
  openId,
  onShow,
  onClose,
  sender,
  sentAt,
}: {
  photos: readonly MessageAttachment[];
  /** The photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  sender: PhotoSender;
  /** When the message was sent. */
  sentAt: string;
}) {
  const index = openId ? photos.findIndex((photo) => photo.id === openId) : -1;
  const photo = index === -1 ? undefined : photos[index];
  const total = photos.length;
  // What it showed last, for closing: by then nothing is open.
  const shown = useRef<string | null>(null);
  const showing = photo?.id ?? null;
  useEffect(() => {
    if (showing) shown.current = showing;
  }, [showing]);

  const lost = openId !== null && index === -1;
  useEffect(() => {
    if (lost) onClose();
  }, [lost, onClose]);

  function step(delta: -1 | 1) {
    if (index === -1 || total < 2) return;
    onShow(photos[(index + delta + total) % total]!.id);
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

  return (
    <Viewer
      open={photo !== undefined}
      onClose={onClose}
      label={photo?.filename ?? ""}
      onKeyDown={onKeyDown}
      // Back to the tile of the photo it was showing, which may not be the
      // one that opened it, beside that one.
      returnFocus={(opener) =>
        shown.current
          ? (opener?.parentElement?.querySelector<HTMLElement>(
              `[${PHOTO_TILE_ATTRIBUTE}="${shown.current}"]`,
            ) ?? null)
          : null
      }
    >
      {photo ? (
        <>
          <header className="fr:flex fr:shrink-0 fr:items-center fr:gap-3 fr:pt-3.5 fr:pr-3.5 fr:pl-5">
            <Face
              name={sender.name}
              src={sender.src}
              tint={sender.tint}
              size="large"
            />
            <div className="fr:min-w-0 fr:flex-1">
              <div className="fr:truncate fr:text-body fr:font-semibold">
                {sender.name}
              </div>
              <HoverWord
                word={formatTimestampFull(sentAt) ?? undefined}
                verbatim
              >
                <time
                  dateTime={sentAt}
                  className="fr:block fr:truncate fr:text-meta fr:text-text-muted"
                >
                  {formatDayTime(sentAt)}
                </time>
              </HoverWord>
            </div>
            {total > 1 ? (
              <span className="fr:mr-2 fr:text-meta fr:text-text-muted fr:tabular-nums">
                {MESSAGE_WORDS.photoPlace(index + 1, total)}
              </span>
            ) : null}
            <IconLink
              label={PHOTOS_COPY.download}
              href={photo.download_url}
              download={photo.filename}
            >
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
            <div className="fr:flex fr:size-full fr:min-w-0 fr:items-center fr:justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL that expires within the hour; Next's optimiser would cache it past that and drop its signature. */}
              <img
                key={photo.id}
                src={photo.download_url}
                alt={photo.filename}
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
          {total > 1 ? (
            <div className="fr:flex fr:shrink-0 fr:justify-center fr:gap-2 fr:pb-4.5">
              {photos.map((thumb, place) => (
                <button
                  key={thumb.id}
                  type="button"
                  aria-label={MESSAGE_WORDS.showPhoto(place + 1, total)}
                  aria-current={place === index ? "true" : undefined}
                  onClick={() => onShow(thumb.id)}
                  className={cn(
                    "fr:size-control-large fr:cursor-pointer fr:overflow-hidden fr:rounded-chip fr:border fr:bg-fill-active fr:p-0",
                    place === index
                      ? "fr:border-text"
                      : "fr:border-line fr:hover:border-line-strong",
                    FOCUS_CLASS,
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL, as above. */}
                  <img
                    src={thumb.preview_url || thumb.download_url}
                    alt=""
                    className="fr:block fr:size-full fr:object-cover"
                  />
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </Viewer>
  );
}
