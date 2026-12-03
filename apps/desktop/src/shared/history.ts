/**
 * Back and forward through the pages the member opened in the app (Paul,
 * 2026-12-03: "sometimes I'm in a channel and I want to go back to a
 * previous one").
 *
 * The web app's own history is the record: every channel, event or page it
 * opens is a history entry, so the shell steps through that and the web app
 * shows whatever the step lands on. Three ways in, as in Slack and Teams:
 * the arrows on the title strip (`title-strip.ts`), Alt+Left / Alt+Right
 * (Cmd+[ / Cmd+] on a Mac) from the menu, and a mouse's back and forward
 * buttons on Windows and Linux.
 */

export type HistoryStep = "back" | "forward";

/** Whether each arrow can be pressed: what the strip draws. */
export interface HistoryState {
  back: boolean;
  forward: boolean;
}

/**
 * The strip's channels. Its sandboxed preload can't import this file, so it
 * spells them out; `history.spec.ts` holds the two to the same names.
 */
export const STRIP_IPC = {
  /** Strip to main: an arrow was pressed. */
  step: "frapp-strip:step",
  /** Main to strip: which arrows can be pressed now. */
  state: "frapp-strip:state",
} as const;

/** The part of Electron's `navigationHistory` this reads. */
interface History {
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
}

export function historyState(history: History): HistoryState {
  return { back: history.canGoBack(), forward: history.canGoForward() };
}

/** Take one step, if there is anywhere to go. Returns whether it moved. */
export function stepHistory(history: History, step: HistoryStep): boolean {
  if (step === "back" && history.canGoBack()) {
    history.goBack();
    return true;
  }
  if (step === "forward" && history.canGoForward()) {
    history.goForward();
    return true;
  }
  return false;
}

/** Only the two words, from a page that is handed nothing it can't send. */
export function parseHistoryStep(value: unknown): HistoryStep | null {
  return value === "back" || value === "forward" ? value : null;
}

/**
 * A mouse's side buttons, which Windows and Linux report on the window as an
 * app command. Everything else (media keys and the like) is left alone.
 */
export function appCommandStep(command: string): HistoryStep | null {
  if (command === "browser-backward") return "back";
  if (command === "browser-forward") return "forward";
  return null;
}

/** The keys, as Slack, Teams and every browser on the platform use them. */
export function historyAccelerators(platform: NodeJS.Platform): Record<HistoryStep, string> {
  return platform === "darwin"
    ? { back: "Command+[", forward: "Command+]" }
    : { back: "Alt+Left", forward: "Alt+Right" };
}
