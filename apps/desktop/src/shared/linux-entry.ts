/**
 * The Linux app's own menu entry (#6550).
 *
 * Frapp for Linux is one AppImage: a file the member downloads and runs, with
 * no installer. So nothing tells the desktop that the app exists: it has no
 * place in the app menu, and the link a browser sign-in comes back on
 * (`auth-link.ts`) opens nothing. Apps shipped this way register themselves,
 * and so does this one: at launch it writes a desktop entry into the member's
 * own applications folder, naming the AppImage as it is now and the link
 * scheme it answers (`src/main/linux-entry.ts` does the writing).
 *
 * It is rewritten at each launch because the file moves: an update saves the
 * new version under its own name, and a member may move
 * the file themselves.
 */

/**
 * What the AppImage runtime tells the app about itself, read from the
 * launch's own environment: the file it was started from, where that file's
 * contents are mounted while it runs, and the member's data folder when
 * their desktop names one. Null when the app isn't running as an AppImage.
 */
export function appImageRuntime(
  env: Readonly<Record<string, string | undefined>>,
): { file: string; mount: string | null; dataHome: string | null } | null {
  const file = env.APPIMAGE;
  if (!file) return null;
  return { file, mount: env.APPDIR || null, dataHome: env.XDG_DATA_HOME || null };
}

/** The entry's file name: the app's id, as the desktop entry rules ask. */
export function desktopEntryFileName(appId: string): string {
  return `${appId}.desktop`;
}

/**
 * A path as one argument of an `Exec` line: quoted, with the characters a
 * quoted argument reserves escaped, then the escapes every string value
 * needs, then `%`, which `Exec` reads as a field code.
 */
function execArgument(value: string): string {
  const quoted = `"${value.replace(/(["`$\\])/g, "\\$1")}"`;
  return quoted.replace(/\\/g, "\\\\").replace(/%/g, "%%");
}

/**
 * The entry's text, or null for a path no entry can name (one with a line
 * break in it). `icon` is left out when the app found none to point at.
 */
export function desktopEntry(options: {
  appName: string;
  appImage: string;
  scheme: string;
  icon: string | null;
}): string | null {
  const { appName, appImage, scheme, icon } = options;
  if (/[\n\r]/.test(`${appName}${appImage}${icon ?? ""}`)) return null;
  return [
    "[Desktop Entry]",
    "Type=Application",
    `Name=${appName.replace(/\\/g, "\\\\")}`,
    // `%U` is where the desktop puts a link it hands the app.
    `Exec=${execArgument(appImage)} %U`,
    ...(icon === null ? [] : [`Icon=${icon.replace(/\\/g, "\\\\")}`]),
    "Terminal=false",
    "Categories=Network;",
    `MimeType=x-scheme-handler/${scheme};`,
    // What the window calls itself, so the desktop files it under this entry.
    `StartupWMClass=${appName}`,
    "",
  ].join("\n");
}
