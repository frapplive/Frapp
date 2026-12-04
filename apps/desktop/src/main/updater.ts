import { app, type MenuItemConstructorOptions } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  FIRST_UPDATE_CHECK_MS,
  parseQuietRestartMark,
  parseUpdateChannel,
  QUIET_RESTART_CHECK_MS,
  readQuietRestart,
  restartsQuietly,
  setUpdateChannel,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_FAILURES_BEFORE_FALLBACK,
  updateMenuItem,
  updatesSupported,
  type UpdateChannel,
  type UpdateState,
  type UpdateStatus,
} from "../shared/update-policy";
import { appImageRuntime } from "../shared/linux-entry";
import {
  cleanUpdateMessage,
  createUpdateProblemQueue,
  isNewerVersion,
  parseReportedKeys,
  updateProblemFor,
  type UpdateProblem,
} from "../shared/update-report";

const channelFile = (): string =>
  path.join(app.getPath("userData"), "update-channel");

function readChannel(): UpdateChannel {
  try {
    return parseUpdateChannel(fs.readFileSync(channelFile(), "utf8"));
  } catch {
    // Never chosen: what every member gets.
    return "latest";
  }
}

function writeChannel(channel: UpdateChannel): void {
  try {
    fs.mkdirSync(path.dirname(channelFile()), { recursive: true });
    fs.writeFileSync(channelFile(), channel);
  } catch {
    // The choice holds until the app quits; the next launch is the default.
  }
}

const quietRestartFile = (): string =>
  path.join(app.getPath("userData"), "quiet-restart.json");

/**
 * Whether this launch is a quiet restart coming back, and the version a
 * quiet install failed for, if one did (`readQuietRestart`). A mark for a
 * failed version is kept, so that version is not tried again on later
 * launches; one that worked is cleared.
 */
export function takeQuietRestart(): { hidden: boolean; failedVersion: string | null } {
  let raw: string | null = null;
  try {
    raw = fs.readFileSync(quietRestartFile(), "utf8");
  } catch {
    // No quiet restart was started.
  }
  const mark = parseQuietRestartMark(raw);
  const read = readQuietRestart({ mark, now: Date.now(), runningVersion: app.getVersion() });
  if (mark !== null && read.failedVersion === null) fs.rmSync(quietRestartFile(), { force: true });
  return read;
}

const reportedProblemFile = (): string =>
  path.join(app.getPath("userData"), "update-problems-reported.json");

function readReportedProblems(): string[] {
  try {
    return parseReportedKeys(fs.readFileSync(reportedProblemFile(), "utf8"));
  } catch {
    return [];
  }
}

function writeReportedProblems(keys: string[]): void {
  try {
    fs.mkdirSync(path.dirname(reportedProblemFile()), { recursive: true });
    fs.writeFileSync(reportedProblemFile(), JSON.stringify(keys));
  } catch {
    // The same failure may be reported once more after the next launch.
  }
}

/** Only a build the `Desktop release` workflow made carries this file. */
const hasUpdateConfig = (): boolean =>
  fs.existsSync(path.join(process.resourcesPath, "app-update.yml"));

/**
 * The app updating itself (#4843), the way Discord and Slack do: it asks the
 * feed shortly after launch and a few times a day, downloads a newer version
 * in the background, and installs it the next time the app quits. Because the
 * app lives in the tray and may not quit for weeks, a downloaded update
 * installs by itself while the window is closed (`restartsQuietly`): the app
 * restarts and comes back hidden. With the window open it says so in the
 * page instead (`status`, which the web app draws as one Restart to update
 * control) and in the menus, and the update waits for the next
 * restart or quit. No system notification: it is not news, and one per
 * release read as nagging (Paul, 2026-12-03).
 *
 * `electron-updater` checks the download before installing it: on Windows
 * against the publisher name the installer was built with, on macOS through
 * the system's own code-signature check, and on Linux, where nothing signs
 * an AppImage, against the checksum in the feed its own API serves. Builds
 * with no update address don't run any of this (`updatesSupported`).
 *
 * A failed check, download or install, and a quiet install that did not
 * take, is held for the web app to report (#6595, `shared/update-report.ts`):
 * `takeProblem` hands it over once, and `null` where the build doesn't update
 * itself.
 *
 * Returns the menu rows, empty where the build doesn't update itself;
 * `status`, what the page is told (`UpdateStatus`); and `restart`, which
 * installs the waiting update now (nothing while none is waiting).
 * `onChange` redraws the menus; `beforeRestart` lets the window really close,
 * since closing it normally only hides it. `windowHidden` says whether the
 * member has the window closed, and `quietFailedVersion` names a version
 * whose quiet install already failed (`takeQuietRestart`).
 */
export function startUpdater(options: {
  onChange: () => void;
  beforeRestart: () => void;
  windowHidden: () => boolean;
  quietFailedVersion: string | null;
}): {
  menuItems: () => MenuItemConstructorOptions[];
  takeProblem: () => UpdateProblem | null;
  status: () => UpdateStatus;
  restart: () => void;
} {
  if (
    !updatesSupported({
      isPackaged: app.isPackaged,
      platform: process.platform,
      hasUpdateConfig: hasUpdateConfig(),
      isAppImage: appImageRuntime(process.env) !== null,
    })
  ) {
    return {
      menuItems: () => [],
      takeProblem: () => null,
      status: () => ({ updates: false, ready: null, failing: false }),
      restart: () => {},
    };
  }

  const problems = createUpdateProblemQueue({
    reportedKeys: readReportedProblems(),
    save: writeReportedProblems,
  });
  // The mark stays until the app runs that version, so a copy that got past
  // it another way (Restart to Update, an install on quit) still carries it:
  // only a copy still behind it failed.
  if (options.quietFailedVersion !== null && isNewerVersion(options.quietFailedVersion, app.getVersion())) {
    problems.record({
      kind: "quiet-restart",
      runningVersion: app.getVersion(),
      offeredVersion: options.quietFailedVersion,
      message: `Restarted to install ${options.quietFailedVersion} and came back on ${app.getVersion()}`,
      at: Date.now(),
    });
  }

  let state: UpdateState = { kind: "idle" };
  let channel = readChannel();
  // The channel the check or download in flight was started for.
  let askedChannel = channel;
  // A version this install downloaded and then could not accept.
  let refusedVersion: string | null = null;
  // Failed tries since the last one that worked (`UPDATE_FAILURES_BEFORE_FALLBACK`).
  let failuresInARow = 0;

  const setState = (next: UpdateState): void => {
    state = next;
    options.onChange();
  };
  const restart = (): void => {
    if (state.kind !== "ready") return;
    options.beforeRestart();
    autoUpdater.quitAndInstall();
  };
  /** Installs with no window and no installer screen, then starts hidden. */
  const restartQuietlyIfClosed = (): boolean => {
    if (!restartsQuietly({ state, windowHidden: options.windowHidden(), failedVersion: options.quietFailedVersion })) {
      return false;
    }
    if (state.kind !== "ready") return false;
    try {
      fs.mkdirSync(path.dirname(quietRestartFile()), { recursive: true });
      fs.writeFileSync(quietRestartFile(), JSON.stringify({ at: Date.now(), version: state.version }));
    } catch {
      // Without the mark the app would come back with its window open.
      return false;
    }
    options.beforeRestart();
    // Silent, and run again afterwards (Windows; the other two always are).
    autoUpdater.quitAndInstall(true, true);
    return true;
  };
  const check = (): void => {
    // A downloaded update is kept; asking again would only restart the row.
    if (state.kind !== "idle") return;
    askedChannel = channel;
    setState({ kind: "checking" });
    autoUpdater.checkForUpdates().catch(() => {
      // Reported through the `error` event below.
    });
  };
  /** The member changed channel while this answer was on its way: ask again. */
  const channelMoved = (): boolean => {
    if (askedChannel === channel) return false;
    setState({ kind: "idle" });
    check();
    return true;
  };

  // Downloads are started below, by hand: with `autoDownload` the library
  // starts one whose failure nothing can catch, and an unhandled rejection in
  // this process puts Electron's error dialog on a member's screen.
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  // Whole files only. A partial download asks for hundreds of byte ranges of
  // one file, each a trip through the API's redirect, to save part of a
  // download that happens every few weeks.
  autoUpdater.disableDifferentialDownload = true;
  setUpdateChannel(autoUpdater, channel);

  autoUpdater.on("update-available", (info) => {
    if (channelMoved()) return;
    if (info.version === refusedVersion) {
      setState({ kind: "idle" });
      return;
    }
    autoUpdater.autoInstallOnAppQuit = true;
    setState({ kind: "downloading", version: info.version });
    autoUpdater.downloadUpdate().catch(() => {
      // Reported through the `error` event below.
    });
  });
  autoUpdater.on("update-not-available", () => {
    failuresInARow = 0;
    if (channelMoved()) return;
    setState({ kind: "idle" });
  });
  autoUpdater.on("error", (error) => {
    // Offline, the feed unreachable, or a download that didn't verify:
    // nothing a member can act on. The next check tries again. On macOS the
    // system checks a download only after it is reported ready, so a refusal
    // arrives here with the row already saying "Restart": that version is
    // not offered again.
    if (state.kind === "ready") refusedVersion = state.version;
    failuresInARow += 1;
    console.warn(`Update check failed: ${error.message}`);
    // The member can't act on it, but whoever wonders why a copy is behind
    // can: the web app reports it (#6595).
    problems.record({
      ...updateProblemFor(state),
      runningVersion: app.getVersion(),
      message: cleanUpdateMessage(String(error?.message ?? error), os.homedir()),
      at: Date.now(),
    });
    setState({ kind: "idle" });
  });
  autoUpdater.on("update-downloaded", (info) => {
    if (askedChannel !== channel) {
      // Downloaded for a channel the member has since left: it must not
      // install itself on quit.
      autoUpdater.autoInstallOnAppQuit = false;
      setState({ kind: "idle" });
      check();
      return;
    }
    failuresInARow = 0;
    setState({ kind: "ready", version: info.version });
    restartQuietlyIfClosed();
  });

  setTimeout(check, FIRST_UPDATE_CHECK_MS);
  setInterval(check, UPDATE_CHECK_INTERVAL_MS);
  // An update that arrived with the window open installs once it is closed.
  setInterval(restartQuietlyIfClosed, QUIET_RESTART_CHECK_MS);

  return {
    takeProblem: () => problems.take(),
    status: () => ({
      updates: true,
      ready: state.kind === "ready" ? state.version : null,
      failing: failuresInARow >= UPDATE_FAILURES_BEFORE_FALLBACK,
    }),
    restart,
    menuItems: () => {
      const row = updateMenuItem(state, app.getName());
      return [
        {
          label: row.label,
          enabled: row.enabled,
          click: row.action === "restart" ? restart : check,
        },
        {
          label: "Get Updates Early (Beta)",
          type: "checkbox",
          checked: channel === "beta",
          click: (item) => {
            channel = item.checked ? "beta" : "latest";
            writeChannel(channel);
            setUpdateChannel(autoUpdater, channel);
            if (state.kind === "ready") {
              // What is waiting was downloaded for the other channel. It
              // stays on disk but no longer installs itself on quit; if the
              // new channel offers it too, the check below brings it back.
              // (On macOS the system may already hold it for the next quit.)
              autoUpdater.autoInstallOnAppQuit = false;
              state = { kind: "idle" };
            }
            options.onChange();
            check();
          },
        },
      ];
    },
  };
}
