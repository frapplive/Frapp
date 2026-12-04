/**
 * The rules of the desktop app's self-update (#4843, ADR-29 decisions 7 and
 * 8), apart from the library that does it (`src/main/updater.ts`).
 *
 * Installers and their update feed are plain files under one address
 * (the `Desktop release` workflow builds the address into a signed app). A feed is a small YAML file naming
 * the newest version; there are two per OS, and which one an installed app
 * reads is its channel:
 *
 * - `latest`: what every member gets. The default.
 * - `beta`: every release lands here first. A member opts in from the menu.
 *
 * Both channels are the same signed files and both open production (ADR-24:
 * a channel is not an environment). Promoting a release copies that
 * version's own kept feed onto the latest one, so nothing is rebuilt or
 * signed again.
 */
export type UpdateChannel = "latest" | "beta";

/** The channel a saved setting names; anything unreadable is the default. */
export function parseUpdateChannel(
  raw: string | null | undefined,
): UpdateChannel {
  const value = raw?.trim();
  return value === "beta" ? "beta" : "latest";
}

/** Long enough after launch that the check never competes with the first page load. */
export const FIRST_UPDATE_CHECK_MS = 30_000;
/** The app can run for weeks in the tray, so it asks again a few times a day. */
export const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "downloading"; version: string }
  | { kind: "ready"; version: string };

/** The menu's update row: what it says and whether it can be clicked. */
export function updateMenuItem(
  state: UpdateState,
  appName: string,
): {
  label: string;
  enabled: boolean;
  action: "check" | "restart" | null;
} {
  switch (state.kind) {
    case "checking":
      return { label: "Checking for Updates…", enabled: false, action: null };
    case "downloading":
      return {
        label: `Downloading ${appName} ${state.version}…`,
        enabled: false,
        action: null,
      };
    case "ready":
      return {
        label: `Restart to Update to ${state.version}`,
        enabled: true,
        action: "restart",
      };
    case "idle":
      return { label: "Check for Updates…", enabled: true, action: "check" };
  }
}

/** How often a downloaded update looks for the window to be closed. */
export const QUIET_RESTART_CHECK_MS = 60_000;
/** How long after a quiet restart a launch still counts as its return. */
export const QUIET_RESTART_FRESH_MS = 5 * 60_000;

/**
 * Whether a downloaded update installs right now, by itself (#6593). An
 * update used to wait for the app to quit, and an app that lives in the tray
 * is never quit: closing the window only hides it. So while the window is
 * closed, the app restarts itself, installs, and comes back hidden. With the
 * window open nothing moves under the member; the page's Restart to update
 * and the menus offer the restart, and it happens once they put the window
 * away.
 *
 * Never again for a version whose quiet install already failed here
 * (`failedVersion`): an install that keeps failing would otherwise quit the
 * app every time it downloaded.
 */
export function restartsQuietly(options: {
  state: UpdateState;
  windowHidden: boolean;
  failedVersion: string | null;
}): boolean {
  const { state } = options;
  return state.kind === "ready" && options.windowHidden && state.version !== options.failedVersion;
}

/** What the app leaves itself before a quiet restart: when, and for which version. */
export type QuietRestartMark = { at: number; version: string };

export function parseQuietRestartMark(raw: string | null | undefined): QuietRestartMark | null {
  try {
    const mark: unknown = JSON.parse(raw ?? "");
    if (typeof mark !== "object" || mark === null) return null;
    const { at, version } = mark as Record<string, unknown>;
    return typeof at === "number" && typeof version === "string" ? { at, version } : null;
  } catch {
    return null;
  }
}

/**
 * What a launch makes of the mark: `hidden` when it is the quiet restart
 * coming back, so no window is thrown in the member's face, and
 * `failedVersion` when the app is still not the version it restarted for.
 */
export function readQuietRestart(options: {
  mark: QuietRestartMark | null;
  now: number;
  runningVersion: string;
}): { hidden: boolean; failedVersion: string | null } {
  const { mark, now, runningVersion } = options;
  if (mark === null) return { hidden: false, failedVersion: null };
  const age = now - mark.at;
  return {
    hidden: age >= 0 && age < QUIET_RESTART_FRESH_MS,
    failedVersion: mark.version === runningVersion ? null : mark.version,
  };
}

/**
 * Whether this build updates itself at all. Not an unpackaged `npm start`.
 * And only a build the `Desktop release` workflow made, which is the one
 * that carries an update address (`app-update.yml`): an unsigned Windows
 * build would install whatever the feed names with no publisher check, and
 * an unsigned Mac build would download an update the system then refuses.
 *
 * On Linux (#6550) only the app running as an AppImage, which is the one
 * file an update can replace. Nothing signs an AppImage, on any app: what an
 * install trusts is the address it was built with (this environment's API,
 * over HTTPS) and the checksum the feed there gives for the file.
 */
export function updatesSupported(options: {
  isPackaged: boolean;
  platform: string;
  hasUpdateConfig: boolean;
  isAppImage: boolean;
}): boolean {
  if (!options.isPackaged || !options.hasUpdateConfig) return false;
  if (options.platform === "linux") return options.isAppImage;
  return options.platform === "darwin" || options.platform === "win32";
}

/**
 * Points the updater at a channel without ever allowing a downgrade.
 * `electron-updater` turns downgrades on whenever a channel is set, and a
 * member leaving the beta must never have an older build installed over a
 * newer one's saved data, so the order of these two lines is the rule.
 */
export function setUpdateChannel(
  updater: { channel: string | null; allowDowngrade: boolean },
  channel: UpdateChannel,
): void {
  updater.channel = channel;
  updater.allowDowngrade = false;
}

/**
 * What the page is told about this copy's updating (Paul, 2026-12-03): a
 * downloaded version waiting for a restart, which it offers as Restart to
 * update; and whether the page should fall back to the download, because
 * this copy doesn't update itself at all or its own updating keeps failing
 * (#6593: an install whose updating failed is the one that needs telling).
 */
export type UpdateStatus = {
  /** Whether this build updates itself (`updatesSupported`). */
  updates: boolean;
  /** The downloaded version waiting to install, or `null`. */
  ready: string | null;
  /** Whether its last `UPDATE_FAILURES_BEFORE_FALLBACK` tries all failed. */
  failing: boolean;
};

/**
 * Failed checks, downloads or installs in a row before the page offers the
 * download. One is not enough: a laptop that was offline for one check is
 * not stuck. Checks are four hours apart, so two in a row is a copy that
 * has not been able to update for hours.
 */
export const UPDATE_FAILURES_BEFORE_FALLBACK = 2;
