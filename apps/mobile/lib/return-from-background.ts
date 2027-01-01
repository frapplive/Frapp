import { AppState, type AppStateStatus } from "react-native";
import { abortable } from "@repo/api-sdk/abort";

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

/**
 * Runs `attempt`, and again each time it failed after the app was left, once
 * the app is back. iOS pauses a left app within seconds and cuts its
 * connections, so what failed then may only need the member back. Only leaving
 * starts another, so a failure with the app in front is thrown as it came.
 */
export async function againOnReturn<T>(
  attempt: () => Promise<T>,
  {
    worthAnother,
    onAgain,
    signal,
  }: {
    /** False for a failure that another try can't change. */
    worthAnother: (error: unknown) => boolean;
    onAgain?: () => void;
    /** Ends the wait for the member, as it ends the attempt. */
    signal?: AbortSignal;
  },
): Promise<T> {
  for (;;) {
    let left = AppState.currentState === "background";
    const leaving = AppState.addEventListener("change", (next) => {
      if (next === "background") left = true;
    });
    try {
      return await attempt();
    } catch (error) {
      if (!left || signal?.aborted || !worthAnother(error)) throw error;
    } finally {
      leaving.remove();
    }
    await abortable(inFront(), signal);
    onAgain?.();
  }
}

/**
 * Resolves once the app is in front, at once when it already is. What was cut
 * off while it was away can fail a moment before the app hears it is back.
 */
function inFront(): Promise<void> {
  if (AppState.currentState === "active") return Promise.resolve();
  return new Promise((resolve) => {
    const returning = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      returning.remove();
      resolve();
    });
  });
}
