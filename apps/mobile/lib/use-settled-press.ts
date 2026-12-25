import { useCallback, useLayoutEffect, useRef } from "react";
import { Keyboard } from "react-native";

/**
 * How long a press waits for the keyboard's last change. On a simulator the
 * change was heard up to 11 ms after the press (#9105); this leaves a busy
 * phone room, and is too short to notice.
 */
const SETTLE_MS = 50;

/**
 * A press that acts on what the box holds once the keyboard has finished with
 * it. For a button that sends or saves what is typed: `SendButton`, and any
 * other that does its job.
 *
 * An iPhone makes the correction it was holding ("mcdonalds" to "McDonald’s")
 * as the button is tapped, and the change reaches JS just behind the press.
 * A press that read the words at once sent them without the correction, and
 * then heard the whole message come back with it as if it had been typed
 * (#9105, and #4632, #5364 and #6588 before it).
 *
 * So with the keyboard up the press waits, then runs as the newest render has
 * it. A second press while it waits is the same press, and leaving the screen
 * meanwhile doesn't take it back.
 */
export function useSettledPress(press: () => void): () => void {
  const latest = useRef(press);
  useLayoutEffect(() => {
    latest.current = press;
  }, [press]);
  const waiting = useRef(false);
  return useCallback(() => {
    if (!Keyboard.isVisible()) {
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
