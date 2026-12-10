/**
 * Exposes `window.frappDesktop` to the web app and nothing else (ADR-29
 * decision 4). Runs sandboxed, so it can reach only `contextBridge` and
 * `ipcRenderer`, and it can't load other files of this app: the channel names
 * are written out here, and `bridge.spec.ts` checks they match `IPC` in
 * `shared/bridge.ts`. The main process re-checks every argument and the
 * sender's origin.
 */
import { contextBridge, ipcRenderer } from "electron";
import type { FrappDesktopBridge } from "../shared/bridge";

const VERSION_ARG = "--frapp-desktop-version=";
const versionArg = process.argv.find((arg) => arg.startsWith(VERSION_ARG));

const bridge: FrappDesktopBridge = {
  version: versionArg ? versionArg.slice(VERSION_ARG.length) : "",
  platform: process.platform as FrappDesktopBridge["platform"],
  setBadgeCount: (count) => ipcRenderer.send("frapp-desktop:set-badge-count", count),
  setUnreadMessages: (unread) => ipcRenderer.send("frapp-desktop:set-unread-messages", unread),
  openExternal: (url) => ipcRenderer.invoke("frapp-desktop:open-external", url),
  showWindow: () => ipcRenderer.send("frapp-desktop:show-window"),
  takeUpdateProblem: () => ipcRenderer.invoke("frapp-desktop:take-update-problem"),
  updateStatus: () => ipcRenderer.invoke("frapp-desktop:update-status"),
  restartToUpdate: () => ipcRenderer.send("frapp-desktop:restart-to-update"),
  datePhotoDownload: (url, takenAt) => ipcRenderer.send("frapp-desktop:date-photo-download", url, takenAt),
};

contextBridge.exposeInMainWorld("frappDesktop", bridge);
