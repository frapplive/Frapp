/**
 * The Frapp desktop app's main process (ADR-29).
 *
 * A thin shell: one window showing the hosted web app, which can keep running
 * in the tray (Windows, Linux) or the dock (macOS) when the window is closed,
 * so it can notify like Discord and Slack do (`shared/close-choice.ts`). Everything a member sees is the web
 * app; this file owns only the window, the menus and what may leave it.
 */
import { app, BrowserWindow, dialog, ipcMain, nativeImage, screen, session, shell, WebContentsView, type WebContents } from "electron";
import { utimes } from "node:fs/promises";
import path from "node:path";
import { launchUrl, resolveAppOrigin, retryUrl } from "../shared/app-url";
import { createAuthLinkGate, findAuthLink } from "../shared/auth-link";
import { KEEP_RUNNING_SWITCHES } from "../shared/keep-running";
import { markDescription, markPng, unreadMark } from "../shared/badge-overlay";
import { parseOpenLink } from "../shared/open-link";
import { appCommandStep, historyState, parseHistoryStep, stepHistory, STRIP_IPC } from "../shared/history";
import { IPC, parseBadgeCount, parseExternalUrl, parseUnreadMessages } from "../shared/bridge";
import { DownloadDates, parsePhotoDownloadDate } from "../shared/download-date";
import { decideNavigation, isPermissionAllowed } from "../shared/navigation";
import { offlinePageHtml, WINDOW_BACKGROUND } from "../shared/offline-page";
import { closeAction, closeQuestion } from "../shared/close-choice";
import {
  appViewBounds,
  keepViewFitted,
  titleStripHtml,
  titleStripWindowOptions,
} from "../shared/title-strip";
import type { UpdateStatus } from "../shared/update-policy";
import type { UpdateProblem } from "../shared/update-report";
import { variantNamed } from "../shared/variant";
import { awayMode, MIN_SIZE, windowIsAway } from "../shared/window-state";
import { loadCloseChoice, loadKeepOnTaskbar, saveCloseChoice } from "./close-choice-store";
import { installContextMenu } from "./context-menu";
import { installLinuxEntry } from "./linux-entry";
import { installAppMenu, launchedHidden } from "./menu";
import { createTray } from "./tray";
import { startUpdater, takeQuietRestart } from "./updater";
import { loadWindowState, trackWindowState } from "./window-state-store";

// Which Frapp this is. `scripts/bundle.mjs` replaces the expression with the
// build's value, so an installed app can't be switched from outside.
const variant = variantNamed(process.env.FRAPP_DESKTOP_VARIANT);
// Before anything reads a path: the name decides the settings folder, and so
// the session, the window position and the one-instance lock. Frapp and
// Frapp Staging each get their own, and run side by side.
app.setName(variant.appName);
app.setPath("userData", path.join(app.getPath("appData"), variant.appName));
// Before the app is ready, or Chromium never reads them: the web app keeps
// counting and notifying while the window is put away (`shared/keep-running.ts`).
for (const name of KEEP_RUNNING_SWITCHES) app.commandLine.appendSwitch(name);

const { origin: appOrigin, rejected } = resolveAppOrigin({
  variant,
  argv: process.argv,
  env: process.env,
  isPackaged: app.isPackaged,
});
if (rejected) console.warn(`Ignoring app URL outside the allow-list: ${rejected}`);

let mainWindow: BrowserWindow | null = null;
let tray: ReturnType<typeof createTray> | null = null;
/**
 * The web app's page in each window. The window's own page is only the title
 * strip (`shared/title-strip.ts`); the web app is a view under it.
 */
const appViews = new WeakMap<BrowserWindow, WebContentsView>();
/** The web app's page in the main window, or null while there is no window. */
function appContents(): WebContents | null {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  return appViews.get(mainWindow)?.webContents ?? null;
}
/** Set when the member chose Quit, so closing the window really quits. */
let quitting = false;
/**
 * Which sign-in link (`variant.authScheme`) is taken: only the one answering the
 * Google or Apple sign-in the member last started here. Any web page can open
 * the scheme, so no other sign-in link is taken. The one other link the app
 * answers is the dashboard's `open` (`openAppLink`), which can only bring the
 * window forward and name a chat channel.
 */
const authLinks = createAuthLinkGate(variant.authScheme);

if (!app.requestSingleInstanceLock()) {
  // A second launch (double-clicking the icon again) hands over to the first.
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    // Windows and Linux deliver a sign-in link as a second launch.
    // An ordinary second launch (the icon again) brings the window forward.
    const link = findAuthLink(argv, variant.authScheme);
    if (link === null || openAuthLink(link) || openAppLink(link)) showWindow();
  });
  // macOS delivers it here, to the running app.
  app.on("open-url", (event, link) => {
    event.preventDefault();
    if (openAuthLink(link) || openAppLink(link)) showWindow();
  });
  app.on("before-quit", () => {
    quitting = true;
  });
  // macOS: clicking the dock icon with no window open brings it back.
  app.on("activate", () => showWindow());
  // The window hides instead of closing, so this fires only on a real quit.
  app.on("window-all-closed", () => app.quit());

  // Every page, including ones the app opens later, gets the same rules.
  app.on("web-contents-created", (_event, contents) => {
    const guard = (event: Electron.Event, url: string): void => {
      const decision = decideNavigation(url, appOrigin);
      if (decision.kind === "stay") return;
      event.preventDefault();
      if (decision.kind === "external") void shell.openExternal(decision.url);
    };
    contents.on("will-navigate", (event, url) => guard(event, url));
    // A server redirect skips `will-navigate`: an app URL answering 302 to
    // another site must not load that site in the window either.
    contents.on("will-redirect", (event, url, _inPlace, isMainFrame) => {
      if (isMainFrame) guard(event, url);
    });
    contents.on("will-attach-webview", (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      const decision = decideNavigation(url, appOrigin);
      if (decision.kind === "external") void shell.openExternal(decision.url);
      if (decision.kind === "stay") contents.loadURL(url).catch(ignoreLoadFailure);
      return { action: "deny" };
    });
  });

  void app.whenReady().then(() => {
    // Windows files a notification under this id; it must match the
    // installer's (`appId` in the variant's electron-builder file) or toasts
    // show no app name.
    if (process.platform === "win32") app.setAppUserModelId(variant.appId);
    registerAuthLinkScheme();
    installPermissionHandlers();
    installBridge();
    const rebuildMenus = (): void => {
      installAppMenu(menus);
      tray?.rebuild();
    };
    rebuildAllMenus = rebuildMenus;
    const quietRestart = takeQuietRestart();
    const updater = startUpdater({
      onChange: () => rebuildMenus(),
      windowHidden: () =>
        windowIsAway(
          !mainWindow || mainWindow.isDestroyed()
            ? null
            : { visible: mainWindow.isVisible(), minimized: mainWindow.isMinimized() },
        ),
      quietFailedVersion: quietRestart.failedVersion,
      // The updater closes the window before `before-quit` fires, and a
      // window that only hides would stop the restart.
      beforeRestart: () => {
        quitting = true;
      },
    });
    takeUpdateProblem = updater.takeProblem;
    updateStatus = updater.status;
    restartToUpdate = updater.restart;
    const menus = {
      isPackaged: app.isPackaged,
      showWindow,
      appContents,
      onChange: () => rebuildMenus(),
      onAwayModeChange: () => moveAwayWindow(),
      updateItems: updater.menuItems,
    };
    installAppMenu(menus);
    if (process.platform !== "darwin") tray = createTray({ ...menus, iconPath: trayIconPath() });
    mainWindow = createWindow({ hidden: launchedHidden() || quietRestart.hidden });
  });
}

function createWindow(options: { hidden?: boolean } = {}): BrowserWindow {
  const state = loadWindowState();
  const win = new BrowserWindow({
    ...state.bounds,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    title: variant.appName,
    backgroundColor: WINDOW_BACKGROUND,
    autoHideMenuBar: true,
    ...titleStripWindowOptions(process.platform),
    // The window's own page is the strip: a constant page with no script,
    // whose preload wires its back and forward arrows.
    webPreferences: {
      preload: path.join(__dirname, "../preload/strip.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: true,
      additionalArguments: [`--frapp-desktop-version=${app.getVersion()}`],
    },
  });
  view.setBackgroundColor(WINDOW_BACKGROUND);
  appViews.set(win, view);
  win.contentView.addChildView(view);
  const fit = (): void => {
    if (win.isDestroyed()) return;
    // The content view the app's view sits in, rather than
    // `getContentSize()`, which Windows rounds from the frame and can leave
    // short of what is drawn on a maximized or scaled window (#7671).
    const { width, height } = win.contentView.getBounds();
    view.setBounds(appViewBounds({ width, height }));
  };
  // The view is refitted on every event that can change the content size,
  // not only `resize` (12-06: a page left taller than its window).
  const stopFitting = keepViewFitted(win, screen, fit);
  win.on("closed", stopFitting);
  // Typing goes to the web app, never to the strip.
  win.on("focus", () => view.webContents.focus());
  // A view's page outlives its window unless it is closed by hand.
  win.on("closed", () => {
    if (!view.webContents.isDestroyed()) view.webContents.close();
  });
  if (state.bounds.x === undefined) win.center();
  // `maximize()` also shows the window, so it waits until the window is shown:
  // a hidden launch at login must stay hidden.
  if (state.maximized) pendingMaximize.add(win);
  trackWindowState(win);
  installContextMenu(view.webContents);
  installHistoryControls(win, view.webContents);

  win.once("ready-to-show", () => {
    if (!options.hidden) reveal(win);
    // Out of sight is the tray, or the Windows taskbar when the member keeps it there.
    else if (awayMode(process.platform, loadKeepOnTaskbar()) === "minimize") win.minimize();
  });
  // Closing the window keeps Frapp running for notifications; Quit ends it.
  // Windows signing out or shutting down closes windows without `before-quit`;
  // hiding instead would hold up the shutdown.
  win.on("session-end", () => {
    quitting = true;
  });
  // Windows drops a taskbar overlay set while the window had no taskbar
  // button (hidden in the tray), so the dot is put back each time it shows.
  win.on("show", () => {
    if (win === mainWindow) showUnreadMark();
  });
  win.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    const action = closeAction(loadCloseChoice(), process.platform);
    if (action === "quit") app.quit();
    else if (action === "away") putAway(win);
    else void askOnFirstClose(win);
  });
  view.webContents.on("did-fail-load", (_event, code, _description, url, isMainFrame) => {
    // -3 is ERR_ABORTED: a navigation the page or we cancelled, not a failure.
    if (!isMainFrame || code === -3 || url.startsWith("data:")) return;
    view.webContents
      .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(offlinePageHtml(retryUrl(url, appOrigin, code), variant.appName))}`)
      .catch(ignoreLoadFailure);
  });

  win
    .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(titleStripHtml(variant.appName, process.platform))}`)
    .catch(ignoreLoadFailure);
  view.webContents.loadURL(launchUrl(appOrigin)).catch(ignoreLoadFailure);
  return win;
}

/** Takes the window out of sight while Frapp keeps running (`awayMode`). */
function putAway(win: BrowserWindow): void {
  if (awayMode(process.platform, loadKeepOnTaskbar()) === "minimize") win.minimize();
  else win.hide();
}

/**
 * A window already put away follows "Keep on the taskbar when closed" at once:
 * turning it on from the tray brings the taskbar button and bubble back
 * without opening the window, and turning it off tucks a minimized window
 * into the tray.
 */
function moveAwayWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const away = windowIsAway({ visible: mainWindow.isVisible(), minimized: mainWindow.isMinimized() });
  if (away) putAway(mainWindow);
}

let askingOnClose = false;
/** Redraws the app menu and the tray menu; set once the app is ready. */
let rebuildAllMenus: () => void = () => {};
/**
 * The first X on Windows and Linux asks whether to keep running or quit, and
 * keeps the answer (`shared/close-choice.ts`). Esc counts as Keep running,
 * what the X did before; the menus' switch changes it later.
 */
async function askOnFirstClose(win: BrowserWindow): Promise<void> {
  if (askingOnClose) return;
  askingOnClose = true;
  try {
    const question = closeQuestion(app.getName(), process.platform);
    const { response } = await dialog.showMessageBox(win, {
      type: "question",
      title: app.getName(),
      ...question,
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response === 1) {
      saveCloseChoice("quit");
      app.quit();
      return;
    }
    saveCloseChoice("keep");
    rebuildAllMenus();
    if (!win.isDestroyed()) putAway(win);
  } finally {
    askingOnClose = false;
  }
}

/**
 * Back and forward (`shared/history.ts`): keep the strip's arrows greyed
 * while there is nowhere to go, and take a mouse's side buttons. The arrows
 * and the menu's keys step the same history.
 */
function installHistoryControls(win: BrowserWindow, contents: WebContents): void {
  const showState = (): void => {
    if (win.isDestroyed() || win.webContents.isDestroyed() || contents.isDestroyed()) return;
    win.webContents.send(STRIP_IPC.state, historyState(contents.navigationHistory));
  };
  // A new page, or a step inside the web app (a channel opened by its router).
  contents.on("did-navigate", showState);
  contents.on("did-navigate-in-page", showState);
  // The strip's page loads after the app's may have moved.
  win.webContents.on("did-finish-load", showState);
  // A sign-in ends on the app after a run of sign-in pages; Back must not
  // walk the member into them again.
  contents.on("did-stop-loading", () => {
    if (!clearHistoryAfterSignIn.delete(contents)) return;
    contents.navigationHistory.clear();
    showState();
  });
  // Windows and Linux: a mouse's back and forward buttons.
  win.on("app-command", (_event, command) => {
    const step = appCommandStep(command);
    if (step !== null) stepHistory(contents.navigationHistory, step);
  });
}

/** Pages finishing a sign-in, whose history is cleared once it lands. */
const clearHistoryAfterSignIn = new WeakSet<WebContents>();

/**
 * `loadURL` rejects when the page fails to load. `did-fail-load` already shows
 * the offline screen for that, and an unhandled rejection would put Electron's
 * "A JavaScript error occurred" dialog on top of it.
 */
function ignoreLoadFailure(): void {}

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createWindow();
    showUnreadMark();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  reveal(mainWindow);
  mainWindow.focus();
}

const pendingMaximize = new WeakSet<BrowserWindow>();

function reveal(win: BrowserWindow): void {
  if (pendingMaximize.delete(win)) win.maximize();
  win.show();
}

function installPermissionHandlers(): void {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((contents, permission, callback, details) => {
    const mediaTypes = "mediaTypes" in details ? (details.mediaTypes ?? []) : [];
    callback(isPermissionAllowed(permission, details.requestingUrl ?? contents.getURL(), appOrigin, mediaTypes));
  });
  ses.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
    const mediaType = details.mediaType;
    const mediaTypes = mediaType === "audio" || mediaType === "video" ? [mediaType] : [];
    return isPermissionAllowed(permission, requestingOrigin, appOrigin, mediaTypes);
  });
}

/** The main-process half of `window.frappDesktop`; see `shared/bridge.ts`. */
function installBridge(): void {
  const fromApp = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean =>
    event.senderFrame?.origin === appOrigin;

  ipcMain.on(IPC.setBadgeCount, (event, value: unknown) => {
    const count = parseBadgeCount(value);
    if (!fromApp(event) || count === null) return;
    unreadBadge = count;
    showUnreadMark();
  });
  // A chat photo the page is about to download, and when it was taken
  // (#7567): its file is dated from that once it lands (`download-date.ts`).
  const downloadDates = new DownloadDates();
  ipcMain.on(IPC.datePhotoDownload, (event, url: unknown, takenAt: unknown) => {
    const noted = parsePhotoDownloadDate(url, takenAt);
    if (!fromApp(event) || noted === null) return;
    downloadDates.note(noted.url, noted.date);
  });
  session.defaultSession.on("will-download", (_event, item) => {
    const date = downloadDates.take(item.getURL());
    if (!date) return;
    item.once("done", (_done, state) => {
      if (state !== "completed") return;
      // Accessed now, modified when the photo was taken. A file the member
      // moved or that can't be touched keeps today's date.
      void utimes(item.getSavePath(), new Date(), date).catch(() => undefined);
    });
  });
  ipcMain.on(IPC.setUnreadMessages, (event, value: unknown) => {
    const unread = parseUnreadMessages(value);
    if (!fromApp(event) || unread === null) return;
    unreadMessages = unread;
    showUnreadMark();
  });
  // An arrow on a window's strip: only that window's own strip page can ask,
  // and it steps that window's web app.
  ipcMain.on(STRIP_IPC.step, (event, value: unknown) => {
    const step = parseHistoryStep(value);
    const win = BrowserWindow.fromWebContents(event.sender);
    if (step === null || !win || win.webContents !== event.sender) return;
    const contents = appViews.get(win)?.webContents;
    if (contents && !contents.isDestroyed()) stepHistory(contents.navigationHistory, step);
  });
  // A click on one of the page's notifications: the page can't raise a window
  // hidden in the tray itself. Only the app's own page can ask.
  ipcMain.on(IPC.showWindow, (event) => {
    if (fromApp(event)) showWindow();
  });
  // A failed update, for the page to report (#6595). Handed over once.
  ipcMain.handle(IPC.takeUpdateProblem, (event) => (fromApp(event) ? takeUpdateProblem() : null));
  // The page's Restart to update control: whether an update is waiting (or
  // updating is stuck), and the press that installs it. Only the app's own
  // page can ask.
  ipcMain.handle(IPC.updateStatus, (event) => (fromApp(event) ? updateStatus() : null));
  ipcMain.on(IPC.restartToUpdate, (event) => {
    if (fromApp(event)) restartToUpdate();
  });
  // Answers whether the browser was opened, so the page can say when it wasn't.
  ipcMain.handle(IPC.openExternal, async (event, value: unknown): Promise<boolean> => {
    const url = parseExternalUrl(value);
    if (!fromApp(event) || url === null) return false;
    // The only page this opens is the start of a sign-in that returns to this
    // app, and its link back is the one expected from now on.
    if (!authLinks.arm(url, appOrigin)) return false;
    try {
      await shell.openExternal(url);
      return true;
    } catch {
      return false;
    }
  });
}

/** Set once the updater starts; nothing failed before then. */
let takeUpdateProblem: () => UpdateProblem | null = () => null;
let updateStatus: () => UpdateStatus = () => ({ updates: false, ready: null, failing: false });
let restartToUpdate: () => void = () => {};

/** The last marks sent, so a window made later (reopened from the tray) gets its mark. */
let unreadBadge = 0;
let unreadMessages = false;

/**
 * The unread mark on the icon (`shared/badge-overlay.ts`): a count of what
 * addresses the member, or, with none, that a channel has new messages.
 *
 * Windows has no badge of its own: the window's taskbar button gets the
 * speech bubble, and the tray icon a dot. macOS and Linux draw the count
 * themselves, in the system's own badge; on macOS that badge also carries a
 * dot for new messages, as Slack's does. Drawing the bubble on the Dock icon
 * needs a Mac to check it on (#6489).
 */
function showUnreadMark(): void {
  const mark = unreadMark(unreadBadge, unreadMessages);
  // The tray is where a closed window's unread shows on Windows and Linux.
  tray?.setUnread(mark.kind);
  if (process.platform === "darwin") {
    app.dock?.setBadge(mark.kind === "messages" ? "\u2022" : mark.kind === "addressed" ? String(mark.count) : "");
    return;
  }
  if (process.platform !== "win32") {
    app.setBadgeCount(unreadBadge);
    return;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const picture = markPng(mark);
  mainWindow.setOverlayIcon(
    picture === null ? null : nativeImage.createFromBuffer(picture),
    markDescription(mark) ?? "",
  );
}

/**
 * Claim the sign-in link scheme for this app. A packaged app registers itself; an
 * unpackaged `npm start` has to name its entry script, or the link would
 * start a bare Electron. The Linux AppImage has no installer to register it
 * with, so it writes its own menu entry, which claims the scheme (#6550).
 */
function registerAuthLinkScheme(): void {
  if (installLinuxEntry(variant)) return;
  const entry = process.argv[1];
  if (process.defaultApp && entry) {
    app.setAsDefaultProtocolClient(variant.authScheme, process.execPath, [path.resolve(entry)]);
  } else {
    app.setAsDefaultProtocolClient(variant.authScheme);
  }
}

/**
 * Finish a sign-in the member started here: load the web app's own callback
 * route with the code the browser brought back (`shared/auth-link.ts`). A
 * link nobody asked for, or one that isn't a sign-in, is dropped. Returns
 * whether the link was taken.
 */
function openAuthLink(link: string): boolean {
  const contents = appContents();
  if (contents === null) return false;
  const target = authLinks.accept(link, appOrigin);
  if (target === null) return false;
  clearHistoryAfterSignIn.add(contents);
  contents.loadURL(target).catch(ignoreLoadFailure);
  return true;
}

/**
 * The dashboard's "Open in the desktop app" link (`shared/open-link.ts`):
 * bring the window forward, on the chat channel it names if it names one.
 * Returns whether the link was one.
 */
function openAppLink(link: string): boolean {
  const open = parseOpenLink(link, appOrigin, variant.authScheme);
  if (open === null) return false;
  if (open.target !== null) appContents()?.loadURL(open.target).catch(ignoreLoadFailure);
  return true;
}

/** The Frapp mark for the tray: bundled as an extra resource when packaged. */
function trayIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "tray.png")
    : path.join(__dirname, "../../../../packages/brand-assets/assets/signet-emblem-B-32.png");
}
