import { app, Menu, type MenuItemConstructorOptions, type WebContents } from "electron";
import { historyAccelerators, stepHistory } from "../shared/history";
import { loadCloseChoice, loadKeepOnTaskbar, saveCloseChoice, saveKeepOnTaskbar } from "./close-choice-store";

/**
 * The application menu. macOS needs one for Copy, Paste and Undo to work at
 * all; on Windows and Linux the bar stays hidden (Alt shows it) and its
 * shortcuts still apply. Developer tools appear only in an unpackaged
 * `npm start`.
 */
export function installAppMenu(options: {
  isPackaged: boolean;
  showWindow: () => void;
  /**
   * The web app's page. Reload, zoom and the developer tools act on it by
   * hand: the roles of those names act on the window's own page, which is
   * only the title strip (`shared/title-strip.ts`).
   */
  appContents: () => WebContents | null;
  onChange: () => void;
  /** Moves a window already put away after "Keep on the taskbar when closed" changes. */
  onAwayModeChange: () => void;
  /** The self-update rows (`updater.ts`); none where the build doesn't update. */
  updateItems: () => MenuItemConstructorOptions[];
}): void {
  const isMac = process.platform === "darwin";
  const updateItems = options.updateItems();
  const updates: MenuItemConstructorOptions[] =
    updateItems.length > 0 ? [...updateItems, { type: "separator" }] : [];
  const settingItems = startAndCloseItems(options.onChange, options.onAwayModeChange);
  const login: MenuItemConstructorOptions[] =
    settingItems.length > 0 ? [...settingItems, { type: "separator" }] : [];
  const keys = historyAccelerators(process.platform);
  const step = (direction: "back" | "forward"): void => {
    const contents = options.appContents();
    if (contents !== null) stepHistory(contents.navigationHistory, direction);
  };
  const view: MenuItemConstructorOptions[] = [
    // The same steps as the strip's arrows (`shared/history.ts`).
    { label: "Back", accelerator: keys.back, click: () => step("back") },
    { label: "Forward", accelerator: keys.forward, click: () => step("forward") },
    { type: "separator" },
    { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => options.appContents()?.reload() },
    ...(options.isPackaged
      ? []
      : [
          {
            label: "Toggle Developer Tools",
            accelerator: isMac ? "Alt+Command+I" : "Ctrl+Shift+I",
            click: () => options.appContents()?.toggleDevTools(),
          },
        ]),
    { type: "separator" },
    { label: "Actual Size", accelerator: "CmdOrCtrl+0", click: () => zoom(options.appContents(), null) },
    { label: "Zoom In", accelerator: "CmdOrCtrl+Plus", click: () => zoom(options.appContents(), 0.5) },
    { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: () => zoom(options.appContents(), -0.5) },
    { type: "separator" },
    { role: "togglefullscreen" },
  ];
  const template: MenuItemConstructorOptions[] = [
    isMac
      ? {
          label: app.name,
          submenu: [
            { role: "about" },
            ...updateItems,
            { type: "separator" },
            ...login,
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit" },
          ],
        }
      : { label: "&File", submenu: [...updates, ...login, { role: "quit" }] },
    { role: "editMenu" },
    { label: "&View", submenu: view },
    {
      role: "windowMenu",
      submenu: [
        { role: "minimize" },
        ...(isMac ? [{ role: "zoom" } as const] : []),
        { label: `Show ${app.getName()}`, click: () => options.showWindow() },
        // Cmd+W / Ctrl+W: the same as the window's X (`shared/close-choice.ts`).
        { role: "close" },
        ...(isMac ? [{ type: "separator" } as const, { role: "front" } as const] : []),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** Step the page's zoom, or put it back to actual size with `null`. */
function zoom(contents: WebContents | null, step: number | null): void {
  if (contents === null) return;
  contents.setZoomLevel(step === null ? 0 : contents.getZoomLevel() + step);
}

const HIDDEN_FLAG = "--hidden";
/** Windows compares the registered arguments, so every read passes the same ones. */
const LOGIN_ITEM = { args: [HIDDEN_FLAG] };

/**
 * Whether this launch came from "Open at Login": Windows passes the flag we
 * registered, macOS reports it.
 */
export function launchedHidden(): boolean {
  if (process.argv.includes(HIDDEN_FLAG)) return true;
  return process.platform === "darwin" && app.getLoginItemSettings().wasOpenedAtLogin === true;
}

/**
 * "Open at Login": off until the member turns it on, like Slack. It opens
 * hidden, in the tray or dock, so signing in to the computer doesn't throw a
 * window in their face (`launchedHidden`). `onChange` redraws every menu that
 * shows it. `null` on Linux, where Electron can't register a login item.
 */
export function openAtLoginItem(onChange: () => void): MenuItemConstructorOptions | null {
  if (process.platform !== "darwin" && process.platform !== "win32") return null;
  return {
    label: process.platform === "darwin" ? "Open at Login" : `Start ${app.getName()} when you sign in`,
    type: "checkbox",
    checked: app.getLoginItemSettings(LOGIN_ITEM).openAtLogin,
    click: (item) => {
      app.setLoginItemSettings({ openAtLogin: item.checked, ...LOGIN_ITEM });
      onChange();
    },
  };
}

/**
 * "Quit when closing the window": the switch behind the first-close question
 * (`shared/close-choice.ts`), so the answer can be changed later. `null` on
 * macOS, where closing the window keeps the app in the Dock.
 */
export function quitOnCloseItem(onChange: () => void): MenuItemConstructorOptions | null {
  if (process.platform === "darwin") return null;
  return {
    label: "Quit when closing the window",
    type: "checkbox",
    checked: loadCloseChoice() === "quit",
    click: (item) => {
      saveCloseChoice(item.checked ? "quit" : "keep");
      onChange();
    },
  };
}

/**
 * "Keep on the taskbar when closed" (#7808): Windows only. Off, a kept-running
 * window hides in the tray by the clock; on, it minimizes to the taskbar, where
 * Windows draws the unread bubble (`awayMode`). Greyed while the X quits,
 * since there it does nothing.
 */
export function keepOnTaskbarItem(
  onChange: () => void,
  onAwayModeChange: () => void,
): MenuItemConstructorOptions | null {
  if (process.platform !== "win32") return null;
  return {
    label: "Keep on the taskbar when closed",
    type: "checkbox",
    checked: loadKeepOnTaskbar(),
    enabled: loadCloseChoice() !== "quit",
    click: (item) => {
      saveKeepOnTaskbar(item.checked);
      onChange();
      onAwayModeChange();
    },
  };
}

/** The start and close switches this system has, in the order both the File and tray menus show them. */
export function startAndCloseItems(
  onChange: () => void,
  onAwayModeChange: () => void,
): MenuItemConstructorOptions[] {
  return [
    openAtLoginItem(onChange),
    quitOnCloseItem(onChange),
    keepOnTaskbarItem(onChange, onAwayModeChange),
  ].filter((item) => item !== null);
}
