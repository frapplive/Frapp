/**
 * The contract between the web app and the shell: `window.frappDesktop`.
 *
 * The preload exposes exactly this, and nothing reaches Node or Electron any
 * other way (ADR-29 decision 4). The web app treats the object's presence as
 * "I am running inside the desktop app". Every argument crossing into the main
 * process is checked here, because the main process must assume the page
 * could be compromised.
 */

import type { UpdateStatus } from "./update-policy";
import type { UpdateProblem } from "./update-report";

/**
 * IPC channel names. The sandboxed preload can't import this file, so it
 * spells them out; `bridge.spec.ts` checks each method sends on its own one.
 */
export const IPC = {
  setBadgeCount: "frapp-desktop:set-badge-count",
  setUnreadMessages: "frapp-desktop:set-unread-messages",
  openExternal: "frapp-desktop:open-external",
  showWindow: "frapp-desktop:show-window",
  takeUpdateProblem: "frapp-desktop:take-update-problem",
  updateStatus: "frapp-desktop:update-status",
  restartToUpdate: "frapp-desktop:restart-to-update",
  datePhotoDownload: "frapp-desktop:date-photo-download",
} as const;

export type FrappDesktopBridge = {
  /** The shell's own version, e.g. "0.1.0" (not the web app's). */
  readonly version: string;
  readonly platform: "darwin" | "win32" | "linux";
  /** The unread count on the dock or taskbar icon; 0 clears it. */
  setBadgeCount(count: number): void;
  /**
   * Whether a channel has new messages that address nobody: the icon's
   * quieter mark, drawn only while the count is 0.
   */
  setUnreadMessages(unread: boolean): void;
  /**
   * Open the Supabase sign-in page in the member's default browser (OAuth,
   * #4841). Resolves to whether the browser was opened: the shell refuses any
   * address that isn't a sign-in returning to this app.
   */
  openExternal(url: string): Promise<boolean>;
  /**
   * Bring the window forward, from the tray if it is hidden there. The page
   * calls it when the member clicks one of its notifications (#4842).
   */
  showWindow(): void;
  /**
   * The last failed update check, download or install, or quiet install that
   * did not take, not yet handed over; `null` when there is none (#6595). Each
   * failure is handed over once, for the page to send to Sentry, since the
   * shell reports nothing itself. Always `null` in a build that doesn't
   * update itself.
   */
  takeUpdateProblem(): Promise<UpdateProblem | null>;
  /**
   * This copy's updating (Paul, 2026-12-03; `UpdateStatus`): the version
   * downloaded and waiting to install, for which the page shows one Restart
   * to update control (the shell raises no notification of its own); and
   * whether the page should offer the download instead, because the copy
   * doesn't update itself or its updating keeps failing.
   */
  updateStatus(): Promise<UpdateStatus>;
  /** Install the waiting update now: the app quits, installs and reopens. */
  restartToUpdate(): void;
  /**
   * Called just before the page downloads a chat photo (#7567): when the
   * photo was taken (ISO), for the shell to give the saved file as its
   * modified time. Only that address's next download is dated
   * (`download-date.ts`).
   */
  datePhotoDownload(url: string, takenAt: string): void;
};

/** The badge stops counting where the dock does: macOS shows up to 99999. */
const MAX_BADGE = 99_999;

/** A badge count the main process will apply, or `null` to ignore the call. */
export function parseBadgeCount(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return null;
  return Math.min(value, MAX_BADGE);
}

/** The unread-messages flag the main process will apply, or `null` to ignore the call. */
export function parseUnreadMessages(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/**
 * A URL `openExternal` may hand to the operating system, or `null`. The
 * bridge exists for one page: Supabase Auth's `authorize` endpoint, which
 * starts Google or Apple sign-in in the browser (#4841). Ordinary links
 * already open in the browser through the navigation rules, so anything else
 * here would only let a compromised page open sites of its choosing with no
 * click, or launch a program through `file:` or an app scheme.
 */
export function parseExternalUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 8192) return null;
  try {
    const url = new URL(value);
    const isSupabaseAuthorize =
      url.protocol === "https:" &&
      url.hostname.endsWith(".supabase.co") &&
      url.pathname === "/auth/v1/authorize" &&
      url.username === "" &&
      url.password === "" &&
      url.port === "";
    return isSupabaseAuthorize ? url.toString() : null;
  } catch {
    return null;
  }
}
