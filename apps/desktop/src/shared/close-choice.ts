/**
 * What the window's X does (Paul, 2026-12-03: "Ask once, the first time").
 * On Windows and Linux the first X asks whether to keep Frapp running, so
 * badges and notifications still arrive, or to quit; the answer is kept and the
 * menus carry a "Quit when closing the window" switch to change it. macOS keeps
 * its own convention: closing the window leaves the app in the Dock, and
 * Cmd+Q quits.
 */
export type CloseChoice = "keep" | "quit";

/** Reads the saved answer; a missing or damaged file means none yet. */
export function parseCloseChoice(raw: string | null): CloseChoice | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const choice = (value as { onClose?: unknown }).onClose;
    return choice === "keep" || choice === "quit" ? choice : null;
  } catch {
    return null;
  }
}

export function serializeCloseChoice(choice: CloseChoice): string {
  return JSON.stringify({ onClose: choice });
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
    detail: `Badges and notifications keep coming while it runs. You can change this from ${where}.`,
    buttons: ["Keep running", "Quit"],
  };
}
