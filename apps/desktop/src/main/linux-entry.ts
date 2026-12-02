import { app } from "electron";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appImageRuntime, desktopEntry, desktopEntryFileName } from "../shared/linux-entry";
import type { Variant } from "../shared/variant";

/**
 * Puts the Linux AppImage in the member's app menu and has it answer its
 * sign-in link (`shared/linux-entry.ts` says why the app does this itself).
 * Returns whether this launch is an AppImage, which is the only kind of
 * Linux build this applies to.
 *
 * Everything here is best effort: a desktop without these folders or tools
 * still runs the app, and only the browser sign-in's way back is lost.
 */
export function installLinuxEntry(variant: Variant): boolean {
  const runtime = process.platform === "linux" && app.isPackaged ? appImageRuntime(process.env) : null;
  if (runtime === null) return false;
  try {
    const data = runtime.dataHome ?? path.join(os.homedir(), ".local", "share");
    const folder = path.join(data, "applications");
    const name = desktopEntryFileName(variant.appId);
    const text = desktopEntry({
      appName: variant.appName,
      appImage: runtime.file,
      scheme: variant.authScheme,
      icon: keptIcon(runtime.mount),
    });
    if (text === null) return true;
    const file = path.join(folder, name);
    if (readOrNull(file) !== text) {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(file, text);
    }
    // Neither tool is everywhere, and a desktop without one reads the entry
    // on its own; a failure reaches the callback and is dropped there.
    execFile("xdg-mime", ["default", name, `x-scheme-handler/${variant.authScheme}`], () => {});
    execFile("update-desktop-database", [folder], () => {});
  } catch {
    // A read-only home folder: the app still runs.
  }
  return true;
}

/**
 * The app's icon, copied out of the AppImage: inside it the icon lives on a
 * mount that is gone when the app quits, and the menu needs it then too.
 */
function keptIcon(mounted: string | null): string | null {
  if (mounted === null) return null;
  try {
    const kept = path.join(app.getPath("userData"), "icon.png");
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    fs.copyFileSync(path.join(mounted, ".DirIcon"), kept);
    return kept;
  } catch {
    return null;
  }
}

function readOrNull(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}
