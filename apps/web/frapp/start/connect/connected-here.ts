import { AI_APPS, type AiApp } from "@repo/validation";

const slot = (requestId: string) => `frapp:connected:${requestId}`;

/** `chapterId` is unknown when Auth had its yes before this request. */
type Connected = { app: AiApp; chapterId: string | null };

/**
 * What this tab's request connected. Auth forgets a request once it is
 * answered, so without this, Back from the app would say the link expired.
 */
export const connectedHere = {
  read(requestId: string | null): Connected | null {
    if (requestId === null) return null;
    try {
      const kept = JSON.parse(
        window.sessionStorage.getItem(slot(requestId)) ?? "null",
      ) as Connected | null;
      return kept && Object.hasOwn(AI_APPS, kept.app) ? kept : null;
    } catch {
      return null;
    }
  },
  write(requestId: string | null, connected: Connected) {
    if (requestId === null) return;
    try {
      window.sessionStorage.setItem(slot(requestId), JSON.stringify(connected));
    } catch {
      // Storage is off: Back says the link expired, which is true too.
    }
  },
};
