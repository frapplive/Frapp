import { AI_APPS, type AiApp } from "@repo/validation";

const slot = (requestId: string) => `frapp:connected:${requestId}`;

/**
 * The app this tab's request connected. Auth forgets a request once it is
 * answered, so without this, Back from the app would say the link expired.
 */
export const connectedHere = {
  read(requestId: string | null): AiApp | null {
    if (requestId === null) return null;
    try {
      const app = window.sessionStorage.getItem(slot(requestId));
      return app !== null && Object.hasOwn(AI_APPS, app)
        ? (app as AiApp)
        : null;
    } catch {
      return null;
    }
  },
  write(requestId: string | null, app: AiApp) {
    if (requestId === null) return;
    try {
      window.sessionStorage.setItem(slot(requestId), app);
    } catch {
      // Storage is off: Back says the link expired, which is true too.
    }
  },
};
