import { useEffect } from "react";
import { BackHandler, Platform } from "react-native";

/**
 * While `open`, Android's back button calls `close` and goes no further: a
 * step of a flow (founding a chapter's colour step, its find panel) goes
 * back a step rather than the navigator popping the flow from under it.
 * Nothing is held while it is closed, nor on web, where there is no
 * hardware back and react-native-web's `BackHandler` only logs an error.
 * The new tree's sheets and menus hold back through their layer
 * (`frapp/ui/layer.tsx`).
 */
export function useBackToClose(open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open || Platform.OS === "web") return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        close();
        return true;
      },
    );
    return () => subscription.remove();
  }, [open, close]);
}
