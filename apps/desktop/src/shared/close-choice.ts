/**
 * What the window's X does (Paul, 2026-12-03: "Ask once, the first time").
 * On Windows and Linux the first X asks whether to keep Frapp running, so
 * badges and notifications still arrive, or to quit; the answer is kept and the
 * menus carry a "Quit when closing the window" switch to change it. macOS keeps
 * its own convention: closing the window leaves the app in the Dock, and
 * Cmd+Q quits.
 */
export type CloseChoice = "keep" | "quit";

/**
 * Everything the close-choice file keeps: the first-close answer, and on
 * Windows whether a kept-running window stays on the taskbar, minimized,
 * instead of hiding in the tray (`awayMode`, #7808). A file written before
 * `keepOnTaskbar` existed reads as the tray.
 */
export type CloseSettings = { choice: CloseChoice | null; keepOnTaskbar: boolean };

/** Reads the saved file; a missing or damaged one means no answer yet and the tray. */
export function parseCloseSettings(raw: string | null): CloseSettings {
  const none: CloseSettings = { choice: null, keepOnTaskbar: false };
  if (raw === null) return none;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return none;
    const { onClose, keepOnTaskbar } = value as { onClose?: unknown; keepOnTaskbar?: unknown };
    return {
      choice: onClose === "keep" || onClose === "quit" ? onClose : null,
      keepOnTaskbar: keepOnTaskbar === true,
    };
  } catch {
    return none;
  }
}

export function serializeCloseSettings(settings: CloseSettings): string {
  return JSON.stringify({
    ...(settings.choice === null ? {} : { onClose: settings.choice }),
    keepOnTaskbar: settings.keepOnTaskbar,
  });
}

/** What a click on X does now: put the window away, quit, or ask first. */
export function closeAction(choice: CloseChoice | null, platform: string): "away" | "quit" | "ask" {
  if (platform === "darwin") return "away";
  if (choice === null) return "ask";
  return choice === "quit" ? "quit" : "away";
}

/** The first-close question. Keep running is button 0, which Esc also picks. */
export function closeQuestion(appName: string, platform: string): {
  message: string;
  detail: string;
  buttons: [string, string];
} {
  const where = platform === "win32" ? "the Frapp icon by the clock" : "the Frapp icon in the tray";
  return {
    message: `Keep ${appName} running when you close the window?`,
    detail: `Badges and notifications keep coming while it runs, and ${where} opens it again. You can change this from there too.`,
    buttons: ["Keep running", "Quit"],
  };
}
