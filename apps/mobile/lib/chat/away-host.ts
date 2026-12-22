import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AwayHost } from "@repo/hooks/use-away-stretch";
import { AppState } from "react-native";

/**
 * How the phone keeps the last visit "While you were away" counts from, and
 * knows Frapp is in front (`useAwayStretch`). `background`, not `inactive`:
 * a permission prompt or the notification shade passes through `inactive`
 * with the app still on screen (`lib/return-from-background.ts`).
 */
export const awayHost: AwayHost = {
  read: (key) => AsyncStorage.getItem(key).catch(() => null),
  write: (key, value) => {
    AsyncStorage.setItem(key, value).catch(() => {
      /* Best effort: a later visit is recorded, and the card waits for it. */
    });
  },
  isShowing: () => AppState.currentState !== "background",
  onShowingChange: (listener) => {
    let showing = AppState.currentState !== "background";
    const subscription = AppState.addEventListener("change", (state) => {
      const next =
        state === "active" ? true : state === "background" ? false : showing;
      if (next === showing) return;
      showing = next;
      listener(next);
    });
    return () => subscription.remove();
  },
};
