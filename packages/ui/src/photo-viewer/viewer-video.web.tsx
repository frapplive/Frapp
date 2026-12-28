"use client";

import { MESSAGE_WORDS } from "@repo/validation";
import { type RefObject, useEffect, useRef, useState } from "react";
import { ViewerFailed } from "./viewer-failed.web";

const VIDEO_CLASS =
  "fr:block fr:max-h-full fr:max-w-full fr:rounded-tile fr:bg-ground";

/** Plays a video, letting a refused play (no press to allow it) pass. */
export function tryPlay(video: HTMLVideoElement) {
  void video.play()?.catch(() => {});
}

/**
 * A video in the viewer: the browser's own player on the link it started
 * with, so a refetch that mints a new link never restarts it. When it stops
 * on an error (a link that expired while it sat paused, or a file this
 * browser can't decode), it asks `refresh` for a fresh link once and goes on
 * from where it stopped; when there is none, the same one, or the fresh one
 * fails too, it says so, and the top bar's Download still has the file.
 */
export function ViewerVideo({
  ref,
  src,
  poster,
  label,
  autoPlay,
  refresh,
}: {
  ref: RefObject<HTMLVideoElement | null>;
  src: string;
  poster?: string;
  label: string;
  autoPlay: boolean;
  refresh?: () => Promise<string | null>;
}) {
  const [playing, setPlaying] = useState(src);
  const [failed, setFailed] = useState(false);
  // Where it stopped when it failed: set while the one retry runs.
  const retry = useRef<{ at: number } | null>(null);
  // A fresh link goes on playing: it was playing, or pressed, when it
  // failed, and a video stepped to has no autoplay to start it again.
  useEffect(() => {
    if (playing !== src && retry.current) {
      if (ref.current) tryPlay(ref.current);
    }
  }, [playing, src, ref]);
  if (failed) {
    return <ViewerFailed>{MESSAGE_WORDS.videoFailed}</ViewerFailed>;
  }
  return (
    <video
      ref={ref}
      src={playing}
      poster={poster}
      aria-label={label}
      controls
      autoPlay={autoPlay}
      playsInline
      // Nothing of a video loads until it is asked to play.
      preload={autoPlay ? "auto" : "none"}
      onLoadedMetadata={(event) => {
        const at = retry.current?.at;
        if (at != null && at > 0) event.currentTarget.currentTime = at;
      }}
      onPlaying={() => {
        retry.current = null;
      }}
      onError={(event) => {
        if (retry.current || !refresh) {
          setFailed(true);
          return;
        }
        retry.current = { at: event.currentTarget.currentTime };
        void refresh()
          .then((fresh) => {
            if (!fresh || fresh === playing) setFailed(true);
            else setPlaying(fresh);
          })
          .catch(() => setFailed(true));
      }}
      // With no first frame and nothing loaded it has no size of its own,
      // so it takes the stage rather than a small black strip.
      className={poster ? VIDEO_CLASS : `${VIDEO_CLASS} fr:size-full`}
    />
  );
}
