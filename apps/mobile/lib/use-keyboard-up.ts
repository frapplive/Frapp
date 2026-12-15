import { useEffect, useState } from "react";
import { Keyboard } from "react-native";

/**
 * Whether the keyboard is on screen. iOS says so as it starts to move
 * (`keyboardWillShow`), so a reader can step aside before the keyboard
 * finishes sliding up; Android has only the `did` events.
 *
 * Read by Ask's opening (`components/ask/ask-opening.tsx`), by Restart to
 * update (`lib/updates/update-ready.ts`), and by the chat composer's bottom
 * edge on the fallback path (`ScreenBottomEdge` in `./keyboard.tsx`).
 */
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(() => Keyboard.isVisible?.() ?? false);
  useEffect(() => {
    const subscriptions = [
      Keyboard.addListener("keyboardWillShow", () => setUp(true)),
      Keyboard.addListener("keyboardDidShow", () => setUp(true)),
      Keyboard.addListener("keyboardWillHide", () => setUp(false)),
      Keyboard.addListener("keyboardDidHide", () => setUp(false)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return up;
}
