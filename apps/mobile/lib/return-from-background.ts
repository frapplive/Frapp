import { AppState, type AppStateStatus } from "react-native";

/**
 * Calls `onReturn` each time the app comes back from the background, and
 * returns the unsubscribe. `background`, not `inactive`: a permission prompt
 * or the notification shade passes through `inactive` with the app still on
 * screen, the line `lib/connection/monitor.ts` and the chat runtime's resume
 * draw too. The tray reads at launch and on return (unread first paint, the
 * deleted-push sweep, #5154) share it so they fire on the same transitions.
 */
export function onReturnFromBackground(onReturn: () => void): () => void {
  let previous: AppStateStatus | null = AppState.currentState;
  const subscription = AppState.addEventListener("change", (next) => {
    if (next === "active" && previous === "background") onReturn();
    previous = next;
  });
  return () => subscription.remove();
}
