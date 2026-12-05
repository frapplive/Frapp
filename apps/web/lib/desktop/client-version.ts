import type { DesktopPlatform } from "@repo/hooks";
import { desktopBridge, type DesktopBridge } from "./bridge";
import { desktopPlatform } from "./get-the-desktop-app";

/** The shell's `process.platform`, in the names the rest of the app uses. */
const SHELL_PLATFORMS: Record<
  NonNullable<DesktopBridge["platform"]>,
  DesktopPlatform
> = {
  darwin: "mac",
  win32: "windows",
  linux: "linux",
};

/**
 * The version shape the API reads (`parseVersionWithBuild` in
 * `apps/api/src/domain/constants/client-version.ts`): one to three parts, each
 * a number of up to nine digits with no leading zero. Anything else would be
 * logged `invalid` and the member recorded as `web`, so it isn't sent.
 */
const PART = "(0|[1-9]\\d{0,8})";
const VERSION = new RegExp(`^${PART}(\\.${PART}){0,2}$`);

/**
 * The `X-Client-Version` the web app sends from inside the desktop app
 * (#6611): `desktop-<mac|windows|linux>/<shell version>`, such as
 * `desktop-windows/0.4.1`, so the API can tell desktop members from browser
 * ones (`requestAppSeen` in `apps/api/src/interface/http/request-app.ts`).
 * `undefined` in a browser, and for a shell whose version or computer it
 * can't name. The API reads the value apart from the phone builds' own, so
 * it never meets the phone app's minimum.
 */
export function desktopClientVersion(): string | undefined {
  const bridge = desktopBridge();
  if (bridge === null) return undefined;
  const version = bridge.version?.trim();
  if (!version || !VERSION.test(version)) return undefined;
  const platform =
    (bridge.platform ? SHELL_PLATFORMS[bridge.platform] : undefined) ??
    // A shell from before #6413 names no platform; its browser engine does.
    desktopPlatform(navigator.userAgent, 0);
  return platform ? `desktop-${platform}/${version}` : undefined;
}
