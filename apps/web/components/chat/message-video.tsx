"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { MessageAttachment } from "@repo/hooks";
import { formatTimer } from "@repo/formatting";
import { PlayGlyph } from "./chat-glyphs";
import { FOCUS_RING } from "@/components/ui/focus";
import { cn } from "@/lib/utils";
import { thumbhashPlaceholderUrl } from "@/lib/chat/photo-preview";
import { blurStyle, storedSize } from "@/lib/photo-image";

/**
 * A video in the thread (#3478): its first frame at its own shape, a play
 * mark and its length, and nothing loads until it is pressed. Tap to play,
 * never autoplay (the owner's pick, 2026-12-07); WhatsApp, iMessage and
 * Discord draw a sent video the same way.
 *
 * Pressing swaps the poster for a `<video controls>` on the attachment's
 * signed URL. The URL forces `Content-Disposition: attachment` like every
 * chat file (`spec/behavior/chat/README.md` § trust boundary); a media
 * element ignores that header and plays it, which was checked in Chromium
 * before this shipped, and a video element never runs a response as a page.
 *
 * The attachments read refetches inside the URL's hour and mints new URLs, so
 * the player keeps the URL it started with: a new one never replaces the
 * source mid-play. If playback errors (the URL expired on a paused video, or
 * the file is one this browser can't decode), it asks for fresh URLs once and
 * resumes where it was; a second error draws the file row, so the file is
 * still there to download.
 */
export function MessageVideo({
  attachment,
  seconds,
  boxStyle,
  frameClassName,
  onNeedFreshUrl,
  fallback,
}: {
  attachment: MessageAttachment;
  /** Its length from the attachment row, or the message's stamp. */
  seconds: number | null;
  /** The photo box rule: as wide as it is at the height cap, never wider than the column. */
  boxStyle: (size: { width: number; height: number }) => CSSProperties;
  frameClassName: string;
  /** Refetches the message's attachments, minting new signed URLs. */
  onNeedFreshUrl: () => void;
  /** What draws when the video can't be played here: the file row. */
  fallback: React.ReactNode;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const retry = useRef<{ at: number; waitingFor: string } | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  // A fresh URL arrived after an error: pick up where it stopped.
  useEffect(() => {
    const pending = retry.current;
    if (!pending || attachment.download_url === pending.waitingFor) return;
    setSrc(attachment.download_url);
  }, [attachment.download_url]);

  if (failed) return <>{fallback}</>;

  const size = storedSize(attachment.width, attachment.height);
  const style: CSSProperties = size
    ? boxStyle(size)
    : // An imported video has no stored size: a 16:9 box, as wide as a
      // photo at the height cap would be.
      { aspectRatio: "16 / 9", width: "320px" };
  const length = seconds != null ? formatTimer(seconds) : null;

  if (src) {
    return (
      <span className={cn(frameClassName, "max-w-full bg-black")} style={style}>
        <video
          ref={video}
          src={src}
          poster={attachment.preview_url ?? undefined}
          controls
          autoPlay
          playsInline
          preload="auto"
          aria-label={attachment.filename}
          className="block h-full max-h-64 w-full max-w-full object-contain"
          onLoadedMetadata={(event) => {
            const at = retry.current?.at;
            if (at != null && at > 0) event.currentTarget.currentTime = at;
          }}
          onPlaying={() => {
            // It played on its fresh URL: a later error gets its own retry.
            retry.current = null;
          }}
          onError={(event) => {
            if (retry.current) {
              setFailed(true);
              return;
            }
            retry.current = {
              at: event.currentTarget.currentTime,
              waitingFor: src,
            };
            onNeedFreshUrl();
          }}
        />
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-label={length ? `Play ${attachment.filename}, ${length}` : `Play ${attachment.filename}`}
      onClick={() => setSrc(attachment.download_url)}
      className={cn(frameClassName, FOCUS_RING, "relative max-w-full bg-surface-1")}
      style={style}
      data-testid="message-video"
    >
      {attachment.preview_url ? (
        // A plain <img>: a signed Storage URL next/image can't route.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={attachment.preview_url}
          alt=""
          className="block h-full w-full object-cover"
          style={blurStyle(thumbhashPlaceholderUrl(attachment.thumbhash))}
        />
      ) : (
        <span
          className="block h-full w-full"
          style={blurStyle(thumbhashPlaceholderUrl(attachment.thumbhash))}
        />
      )}
      <VideoMarks length={length} />
    </button>
  );
}

/** The play mark in the middle and the length in the corner. */
export function VideoMarks({ length }: { length: string | null }) {
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white">
          <PlayGlyph className="h-5 w-5" />
        </span>
      </span>
      {length ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-sm bg-black/55 px-1.5 text-caption font-medium tabular-nums text-white"
        >
          {length}
        </span>
      ) : null}
    </>
  );
}
