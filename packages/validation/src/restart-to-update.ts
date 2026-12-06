/**
 * The words both apps say when a downloaded update is waiting for a restart
 * (`spec/ui/design-system/writing.md`): the desktop app's sidebar control and bar
 * (`apps/web/lib/desktop/update-ready.ts`), and the phone's pill once an
 * over-the-air update has downloaded (`apps/mobile/lib/updates/update-ready.ts`,
 * #7103). One set, so the same moment reads the same on every app (P6.5).
 */
export const RESTART_TO_UPDATE_WORDS = {
  restart: "Restart to update",
  ready: (version: string) => `Version ${version} is ready.`,
  railLabel: (version: string) => `Restart to update to ${version}`,
  /** The phone's pill, for a screen reader: what a press does. */
  restartHint: "Restarts Frapp now. Your chat drafts are kept.",
  /** The phone's pill's Dismiss, for a screen reader. */
  dismissHint: "The update runs the next time you open Frapp.",
} as const;
