import { useCallback, useLayoutEffect, useRef } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * How long Send waits for the keyboard's last change. On a simulator the
 * change is heard within a millisecond of the press; this is three frames,
 * for a phone that is busy, and too short to notice.
 */
const SETTLE_MS = 50;

/**
 * A press that acts on what the box holds once the keyboard has finished with
 * it. For a button that sends what is typed and stays: `SendButton`, and any
 * other that does its job.
 *
 * An iPhone makes the correction it was holding ("mcdonalds" to "McDonald’s")
 * as the button is tapped, and the change reaches JS just behind the press.
 * A press that read the words at once sent them without the correction, and
 * then heard the whole message come back with it as if it had been typed
 * (#9105, and #4632, #5364 and #6588 before it). So on an iPhone with the
 * keyboard up the press waits, then runs as the newest render has it. A
 * second press while it waits is the same press, and leaving the screen
 * meanwhile doesn't take it back.
 *
 * Android's keyboard hasn't been seen to do this, so there it acts at once.
 */
export function useSettledPress(press: () => void): () => void {
  const latest = useRef(press);
  useLayoutEffect(() => {
    latest.current = press;
  }, [press]);
  const waiting = useRef(false);
  return useCallback(() => {
    if (Platform.OS !== "ios" || !Keyboard.isVisible()) {
      latest.current();
      return;
    }
    if (waiting.current) return;
    waiting.current = true;
    setTimeout(() => {
      waiting.current = false;
      latest.current();
    }, SETTLE_MS);
  }, []);
}
