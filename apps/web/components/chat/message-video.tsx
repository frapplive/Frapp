"use client";

import { useRef, useState, type CSSProperties } from "react";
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
 * resumes where it was. When that read fails, brings back the same URL, or
 * the fresh one errors too, it draws the file row, so the file is still
 * there to download.
 */

/**
 * The box of a video with no stored size (an imported one): 16:9 at 320 px
 * wide, the width a link card's video takes, and the same box while it loads
 * and once loaded, so the row never jumps.
 */
export const UNSIZED_VIDEO_BOX: CSSProperties = {
  aspectRatio: "16 / 9",
  width: "320px",
};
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
  /**
   * Re-reads the message's attachments, minting new signed URLs, and
   * answers this video's new URL, or null when the read failed.
   */
  onNeedFreshUrl: () => Promise<string | null>;
  /** What draws when the video can't be played here: the file row. */
  fallback: React.ReactNode;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Where playback stopped when it errored: set while the one retry runs.
  const retry = useRef<{ at: number } | null>(null);

  if (failed) return <>{fallback}</>;

  const size = storedSize(attachment.width, attachment.height);
  const style: CSSProperties = size ? boxStyle(size) : UNSIZED_VIDEO_BOX;
  const length = seconds != null ? formatTimer(seconds) : null;

  if (src) {
    return (
      <span className={cn(frameClassName, "max-w-full bg-black")} style={style}>
        <video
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
            const stoppedAt = event.currentTarget.currentTime;
            retry.current = { at: stoppedAt };
            void onNeedFreshUrl().then((fresh) => {
              if (!fresh || fresh === src) setFailed(true);
              else setSrc(fresh);
            });
          }}
        />
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-label={
        length
          ? `Play ${attachment.filename}, ${length}`
          : `Play ${attachment.filename}`
      }
      onClick={() => setSrc(attachment.download_url)}
      className={cn(
        frameClassName,
        FOCUS_RING,
        "group relative max-w-full bg-surface-1",
      )}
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
        {/* The video link card's play button (`link-preview-card.tsx`), so a
            sent video and a YouTube link read as the same control. */}
        <span className="flex size-12 items-center justify-center rounded-full bg-black/55 text-white transition-colors group-hover:bg-black/70">
          <PlayGlyph className="size-6" />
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
