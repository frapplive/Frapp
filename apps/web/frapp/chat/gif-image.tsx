"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { useAutoplayGifs } from "@repo/hooks";
import type { ChatMessage } from "@repo/chat-core/types";
import { cn } from "../ui/cn";
import { MessageGif, wholeBox } from "@repo/ui/web/message-files";

/**
 * A still GIF's play: while the pointer is over it or the keyboard's focus
 * is on it, as Slack and Discord play theirs with autoplay off (#4657,
 * #6817). A touch screen has no hover, so a tap plays it and a second tap
 * stops it, as the phone's row does; `toggle` is that tap, for a still that
 * has nothing else to do on a click (a picker's tile sends instead). A
 * mouse's click toggles the hover's play the same way. Spread `on` onto the
 * element that plays it.
 */
export function useGifHover() {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [toggled, setToggled] = useState(false);
  // A press is under way: the focus it brings is the pointer's, not the
  // keyboard's, so it doesn't play the GIF by itself (a tap's focus would
  // otherwise start it before the tap's own toggle stopped it).
  const pressing = useRef(false);
  const on = useMemo(
    () => ({
      onPointerEnter: (event: ReactPointerEvent) => {
        // A finger "enters" only as it taps: the tap decides.
        if (event.pointerType !== "touch") setHovered(true);
      },
      onPointerLeave: (event: ReactPointerEvent) => {
        setHovered(false);
        if (event.pointerType !== "touch") setToggled(false);
      },
      onPointerDown: () => {
        pressing.current = true;
      },
      onPointerUp: () => {
        pressing.current = false;
      },
      onFocus: () => {
        if (!pressing.current) setFocused(true);
      },
      onBlur: () => {
        setFocused(false);
        setToggled(false);
      },
    }),
    [],
  );
  const toggle = useCallback(() => setToggled((now) => !now), []);
  // A tap flips whatever hover or focus is doing.
  return { playing: toggled !== (hovered || focused), on, toggle };
}

/**
 * Whether `target` is on screen or about to be: a still doesn't fetch its
 * GIF until then, so a picker's grid of stills reads only the tiles the
 * member can reach (the autoplaying tiles are `loading="lazy"` for the same
 * reason). Without an `IntersectionObserver` it is always near.
 */
function useNearViewport(target: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    const node = target.current;
    if (near || !node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: GIF_STILL_NEAR },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [near, target]);
  return near;
}

/** How far outside the view a still starts fetching: about a row of tiles. */
const GIF_STILL_NEAR = "200px";

/**
 * A GIF held on its first frame, playing only while `playing`, for a member
 * who turned Play GIFs automatically off (#6817). The still is painted on a
 * canvas from the same image, so no second rendition is stored or fetched
 * (the GIF search's results carry only animated renditions); the canvas
 * stays mounted, so a hover keeps it. The image is fetched only once the
 * still is near the view, or once it is asked to play. Decorative: the caller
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
  const near = useNearViewport(canvas);
  // The first frame, painted once the image loads. A cross-origin image
  // taints the canvas, which only stops reading its pixels back.
  useEffect(() => {
    if (!near) return;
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
  }, [near, url, width, height]);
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
 * A GIF message's GIF (#4631). It plays on sight unless Play GIFs
 * automatically is off (`useAutoplayGifs`); then it holds its first frame
 * under a "GIF" mark and plays while hovered or focused, or from a tap
 * until the next one (#6817), as the phone's row holds it still until a
 * tap.
 */
export function MessageGifImage({
  gif,
  own,
  sending,
}: {
  gif: NonNullable<ChatMessage["gif"]>;
  /** Still on its way. */
  sending?: boolean;
  /** The viewer's own bubble: on the right. */
  own?: boolean;
}) {
  const still = !useAutoplayGifs();
  const { playing, on, toggle } = useGifHover();
  const { url, title } = gif;
  const { width, height } = wholeBox(gif);
  return (
    <MessageGif
      edges={gif}
      title={title}
      own={own}
      sending={sending}
      still={still}
      playing={playing}
      on={on}
      onToggle={toggle}
    >
      {still ? (
        <GifStill
          url={url}
          width={width}
          height={height}
          playing={playing}
          className="fr:block fr:size-full"
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- a GIF provider's URL; Next's image optimiser doesn't take animated GIFs.
        <img
          src={url}
          alt={title}
          width={width}
          height={height}
          className="fr:block fr:size-full"
        />
      )}
    </MessageGif>
  );
}
