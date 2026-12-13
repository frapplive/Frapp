"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAutoplayGifs } from "@repo/hooks";
import type { ChatMessage } from "@repo/chat-core/types";
import { size } from "@repo/theme/tokens";
import { MESSAGE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";

/**
 * A still GIF's play: while the pointer is over it or it holds focus, as
 * Slack and Discord play theirs with autoplay off (#4657, #6817). Spread
 * `on` onto the element that plays it.
 */
export function useGifHover() {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const on = useMemo(
    () => ({
      onPointerEnter: () => setHovered(true),
      onPointerLeave: () => setHovered(false),
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    }),
    [],
  );
  return { playing: hovered || focused, on };
}

/**
 * A GIF held on its first frame, playing only while `playing`, for a member
 * who turned Play GIFs automatically off (#6817). The still is painted on a
 * canvas from the same image, so no second rendition is stored or fetched;
 * the canvas stays mounted, so a hover keeps it. Decorative: the caller
 * labels it, and sits it in a `fr:relative` box.
 */
export function GifStill({
  url,
  width,
  height,
  playing,
  className,
}: {
  url: string;
  width: number;
  height: number;
  playing: boolean;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  // The first frame, painted once the image loads. A cross-origin image
  // taints the canvas, which only stops reading its pixels back.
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
        data-slot="gif-still"
        width={width}
        height={height}
        aria-hidden="true"
        className={className}
      />
      {playing ? (
        // eslint-disable-next-line @next/next/no-img-element -- a GIF provider's animated WebP, hotlinked; Next's image optimiser would re-encode it.
        <img
          src={url}
          alt=""
          width={width}
          height={height}
          decoding="async"
          className={cn(className, "fr:absolute fr:inset-0")}
        />
      ) : null}
    </>
  );
}

/**
 * A GIF message's GIF (#4631), at its own shape inside the lone photo's box
 * so the list doesn't jump as it loads. It plays on sight unless Play GIFs
 * automatically is off (`useAutoplayGifs`); then it holds its first frame
 * under a "GIF" mark and plays while hovered or focused (#6817), as the
 * phone's row holds it still until a tap.
 */
export function MessageGifImage({
  gif,
}: {
  gif: NonNullable<ChatMessage["gif"]>;
}): ReactNode {
  const autoplay = useAutoplayGifs();
  const scale = Math.min(
    1,
    size.photoAlone / Math.max(gif.width, gif.height, 1),
  );
  const width = Math.round(gif.width * scale);
  const height = Math.round(gif.height * scale);
  if (autoplay) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a GIF provider's URL; Next's image optimiser doesn't take animated GIFs.
      <img
        src={gif.url}
        alt={gif.title}
        width={width}
        height={height}
        className="fr:mt-1.5 fr:block fr:rounded-tile"
      />
    );
  }
  return <StillMessageGif gif={gif} width={width} height={height} />;
}

function StillMessageGif({
  gif,
  width,
  height,
}: {
  gif: NonNullable<ChatMessage["gif"]>;
  width: number;
  height: number;
}) {
  const { playing, on } = useGifHover();
  return (
    <button
      type="button"
      aria-label={MESSAGE_WORDS.gif(gif.title)}
      aria-description={MESSAGE_WORDS.gifStillHint}
      className={cn(
        "fr:relative fr:mt-1.5 fr:block fr:cursor-default fr:overflow-hidden fr:rounded-tile fr:border-0 fr:bg-fill-active fr:p-0",
        FOCUS_CLASS,
      )}
      {...on}
    >
      <GifStill
        url={gif.url}
        width={width}
        height={height}
        playing={playing}
        className="fr:block fr:size-full"
      />
      {playing ? null : (
        <span
          aria-hidden="true"
          data-slot="gif-badge"
          className="fr:absolute fr:bottom-1.5 fr:left-1.5 fr:rounded-control fr:border fr:border-line-strong fr:bg-float fr:px-1.5 fr:py-0.5 fr:text-caption fr:text-text"
        >
          {MESSAGE_WORDS.gifBadge}
        </span>
      )}
    </button>
  );
}
