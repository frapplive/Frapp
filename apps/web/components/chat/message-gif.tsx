"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useAutoplayGifs } from "@repo/hooks";
import { gifBoxSize, type MessageGif } from "@repo/chat-core/types";
import { FOCUS_RING } from "@/components/ui/focus";
import { cn } from "@/lib/utils";

/** A GIF's box in the thread: at most 300px wide or 200px tall. */
const GIF_MAX = { width: 300, height: 200 };

const IMAGE_CLASS = "block h-auto max-w-full rounded-md bg-surface-1";

/**
 * A GIF message's GIF (#4631): looping, silent, sized from its stored edges
 * before it loads so the thread never jumps, and a little smaller than a
 * photo, as Discord and Slack draw GIFs. Hotlinked from the provider's media
 * host, which the API checked on send.
 *
 * It plays on sight whatever the system's reduced-motion setting, as
 * Discord's "Automatically play GIFs" does (Winston, 2026-11-30). A member
 * who turned Play GIFs automatically off (`useAutoplayGifs`) gets its first
 * frame with a "GIF" badge, playing while hovered or focused, as Slack and
 * Discord do with theirs off (#4657). The still is drawn from the same
 * image, so no second rendition is stored or fetched.
 */
export function MessageGifImage({ gif }: { gif: MessageGif }) {
  const autoplay = useAutoplayGifs();
  const { width, height } = gifBoxSize(gif, GIF_MAX);
  const alt = gif.title ? `GIF: ${gif.title}` : "GIF";
  const style = { aspectRatio: `${gif.width} / ${gif.height}`, width };

  if (autoplay) {
    return (
      <div className="mt-1" data-testid="message-gif">
        {/* eslint-disable-next-line @next/next/no-img-element -- an animated WebP from the GIF provider; next/image would re-encode it */}
        <img
          src={gif.url}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
          className={IMAGE_CLASS}
          style={style}
        />
      </div>
    );
  }
  return (
    <StillGif gif={gif} alt={alt} width={width} height={height} style={style} />
  );
}

function StillGif({
  gif,
  alt,
  width,
  height,
  style,
}: {
  gif: MessageGif;
  alt: string;
  width: number;
  height: number;
  style: { aspectRatio: string; width: number };
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const playing = hovered || focused;
  return (
    <div className="mt-1" data-testid="message-gif">
      <button
        type="button"
        aria-label={alt}
        aria-description="Plays while hovered or focused"
        className={cn("relative block max-w-full rounded-md", FOCUS_RING)}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        <GifFrame
          url={gif.url}
          width={width}
          height={height}
          playing={playing}
          className={IMAGE_CLASS}
          style={style}
        />
        {playing ? null : (
          <span
            aria-hidden="true"
            className="absolute bottom-1.5 left-1.5 rounded-[5px] border border-border bg-popover px-1 text-caption font-bold text-foreground"
          >
            GIF
          </span>
        )}
      </button>
    </div>
  );
}

/**
 * A GIF held on its first frame, playing only while `playing` (#4657): for a
 * member who turned Play GIFs automatically off, in the thread and in the
 * GIF picker.
 * The still is drawn on a canvas from the same image, so no second rendition
 * is stored or fetched; the canvas stays mounted, so it survives a hover.
 * Decorative: the caller labels it.
 */
export function GifFrame({
  url,
  width,
  height,
  playing,
  className,
  style,
}: {
  url: string;
  width: number;
  height: number;
  playing: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);

  // The first frame, painted once the image loads. A cross-origin image
  // taints the canvas, which only stops reading its pixels back; drawing it
  // is allowed.
  useEffect(() => {
    const image = new Image();
    let live = true;
    image.onload = () => {
      const target = canvas.current;
      if (!live || !target) return;
      target.getContext("2d")?.drawImage(image, 0, 0, width, height);
    };
    image.src = url;
    return () => {
      live = false;
      image.onload = null;
    };
  }, [url, width, height]);

  return (
    <>
      <canvas
        ref={canvas}
        data-testid="message-gif-still"
        width={width}
        height={height}
        aria-hidden="true"
        className={className}
        style={style}
      />
      {playing ? (
        /* eslint-disable-next-line @next/next/no-img-element -- an animated WebP from the GIF provider; next/image would re-encode it */
        <img
          src={url}
          alt=""
          width={width}
          height={height}
          decoding="async"
          className={cn(className, "absolute inset-0 h-full w-full")}
        />
      ) : null}
    </>
  );
}
