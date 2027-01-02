import { Platform } from "react-native";
import { timing } from "@repo/theme/phone";
import { onReturnFromBackground } from "./return-from-background";

/**
 * Calls `show` once a tile for a pick's photos can be drawn without being seen
 * before they are chosen, and returns what calls it off. Called as the library
 * or the camera goes up.
 *
 * Neither phone tells the app that a photo was chosen: expo-image-picker
 * answers a pick only once it has copied every photo out, seconds after the
 * picker closed. A cancel is answered at once, so what is still unanswered
 * when the box is in sight again is photos being copied.
 *
 * - iOS puts the picker over the app, which stays active behind it: the tile is
 *   drawn under it. Cancel answers before the picker goes, so the tile is gone
 *   by then. A library pulled down answers as its slide ends, so the tile can
 *   show for the last of it.
 * - Android's picker is a screen of its own, and its answer comes as the app
 *   returns: the tile waits for the return, and a beat for a cancel to land.
 */
export function oncePickerCloses(show: () => void): () => void {
  if (Platform.OS !== "android") {
    const timer = setTimeout(show, timing.pickerCoversBox);
    return () => clearTimeout(timer);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = onReturnFromBackground(() => {
    clearTimeout(timer);
    timer = setTimeout(show, timing.pickerAnswers);
  });
  return () => {
    stop();
    clearTimeout(timer);
  };
}
