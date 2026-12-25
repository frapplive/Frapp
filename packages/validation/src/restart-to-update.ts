/**
 * The words both apps say when a downloaded update is waiting for a restart:
 * the desktop app's sidebar control and bar
 * (`apps/web/lib/desktop/update-ready.ts`), and the phone's pill once an
 * over-the-air update has downloaded (`apps/mobile/lib/updates/update-ready.ts`,
 * #7103). One set, so the same moment reads the same on every app.
 */
export const RESTART_TO_UPDATE_WORDS = {
  restart: "Restart to update",
  ready: (version: string) => `Version ${version} is ready.`,
  railLabel: (version: string) => `Restart to update to ${version}`,
  /** The phone's button, under a line that already says `restart`. */
  restartButton: "Restart",
  /** The phone's button, for a screen reader: what a press does. */
  restartHint: "Restarts Frapp now.",
  /** The phone's pill's Dismiss, for a screen reader. */
  dismissHint: "The update runs the next time you open Frapp.",
} as const;
