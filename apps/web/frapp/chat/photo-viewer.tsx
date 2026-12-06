"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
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
import { useLayerHost } from "../ui/layer-host";

/** Who sent the photos, as the message row draws them. */
export interface PhotoSender {
  name: string;
  src?: string | null;
  tint?: { fill: string; text: string } | null;
}

/**
 * A message's photos opened large (R15Messages, "A photo opened large"):
 * over the whole window, who sent it and when, which one of how many,
 * Download and the close in the top bar, arrows at the sides, and the others
 * as thumbnails underneath. No zoom, video or reply (the board's note 6).
 *
 * Download is a link to the photo's signed URL, which the server sends with
 * `Content-Disposition: attachment`, so following it saves the photo (the
 * words are `PHOTOS_COPY.download`, as the phone's Save is `PHOTOS_COPY`'s).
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
  const host = useLayerHost();
  const opener = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const index = openId ? photos.findIndex((photo) => photo.id === openId) : -1;
  const photo = index === -1 ? undefined : photos[index];
  const total = photos.length;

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
    <RadixDialog.Root
      open={photo !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <RadixDialog.Portal container={host}>
        <RadixDialog.Overlay className="fr:fixed fr:inset-0 fr:z-scrim fr:bg-scrim fr:backdrop-blur-scrim fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none" />
        <RadixDialog.Content
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          ref={content}
          onOpenAutoFocus={(event) => {
            const active = document.activeElement;
            opener.current = active instanceof HTMLElement ? active : null;
            // The viewer itself takes the focus, not Download: the first
            // control's hover word would open, and the first Escape would
            // close that instead of the viewer. The arrow keys work from here.
            event.preventDefault();
            content.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
          className="fr:fixed fr:inset-window-inset fr:z-dialog fr:flex fr:flex-col fr:rounded-pane fr:border fr:border-line-strong fr:bg-pane fr:font-sans fr:text-text fr:shadow-dialog fr:outline-none fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none"
        >
          {photo ? (
            <>
              <RadixDialog.Title className="fr:sr-only">
                {photo.filename}
              </RadixDialog.Title>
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
                  <HoverWord word={formatTimestampFull(sentAt) ?? undefined}>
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
                <RadixDialog.Close asChild>
                  <IconButton label={CONTROL_WORDS.close}>
                    <X aria-hidden="true" />
                  </IconButton>
                </RadixDialog.Close>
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
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
