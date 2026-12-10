import { useCallback, useEffect, useRef, useState } from "react";
import type { Image } from "expo-image";
import * as Sentry from "@sentry/react-native";
import { useAutoplayGifs } from "@repo/hooks";

/**
 * A GIF's play or pause the native side refused (FRAPP-MOBILE-14). The call
 * looks the view up by tag on the main thread, so a row the list unmounted
 * or recycled since then rejects with "ViewNotFound: Unable to find the
 * 'ImageView' view": there is nothing left to play or pause, and that one is
 * dropped. Anything else is reported, since the GIF may now disagree with
 * its badge. Shared by today's phone chat and the new look's (#7570).
 */
export function reportGifAnimationError(error: unknown) {
  if (error instanceof Error && error.message.includes("ViewNotFound")) return;
  Sentry.captureException(error, {
    level: "warning",
    fingerprint: ["expo-image", "gif-animation"],
  });
}

/**
 * A GIF's play and pause in a message, as both phone chats draw it (#4631,
 * #4657). It plays on sight unless Play GIFs automatically is off
 * (`useAutoplayGifs`); then it is `still`, and `toggle` (a tap) plays it
 * until the next. A tap's play lasts while the switch stays off: turned on
 * and off again, the GIF starts still. Turning the switch off while one
 * plays stops it.
 *
 * `image` goes on the expo-image `Image`, with `autoplay={playing}`. The
 * first render needs no call, since expo-image applies `autoplay` as the
 * image loads; only a later change goes through the handle
 * (FRAPP-MOBILE-14).
 */
export function useGifPlayback() {
  const still = !useAutoplayGifs();
  const [played, setPlayed] = useState(false);
  // Reset during render, not in an effect.
  const [playedUnder, setPlayedUnder] = useState(still);
  if (playedUnder !== still) {
    setPlayedUnder(still);
    if (played) setPlayed(false);
  }
  const playing = !still || played;
  const image = useRef<Image>(null);
  const applied = useRef(playing);
  useEffect(() => {
    if (applied.current === playing) return;
    applied.current = playing;
    const handle = image.current;
    if (!handle) return;
    (playing ? handle.startAnimating() : handle.stopAnimating()).catch(
      reportGifAnimationError,
    );
  }, [playing]);
  const toggle = useCallback(() => setPlayed((now) => !now), []);
  return { still, played, playing, toggle, image };
}
