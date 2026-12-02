import { useSyncExternalStore } from "react";
import { normalizeApiBaseUrl } from "@repo/api-sdk";
import type { DesktopPlatform } from "@repo/hooks";
import { phonePlatform } from "@repo/validation";
import { createDismissedSuggestion } from "@/lib/dismissed-suggestion";
import { desktopBridge } from "@/lib/desktop/bridge";

/**
 * Who the Get the desktop app bar is for (#6423): someone reading Frapp in a
 * browser on a computer the desktop app is published for.
 */

/**
 * The kind of computer a browser runs on, or null for anything the desktop
 * app isn't built for: a phone, a tablet, a Chromebook. An iPad says it is a
 * Mac, and is told apart by its touch screen, which no Mac has. Android and
 * ChromeOS say "Linux" too, so they are ruled out before Linux (#6550) is read.
 */
export function desktopPlatform(
  userAgent: string | null | undefined,
  maxTouchPoints: number,
): DesktopPlatform | null {
  if (typeof userAgent !== "string") return null;
  if (phonePlatform(userAgent) !== null) return null;
  if (/\b(Android|iPad|CrOS)\b/.test(userAgent)) return null;
  if (/\bWindows NT\b/.test(userAgent)) return "windows";
  if (/\bMacintosh\b/.test(userAgent)) return maxTouchPoints > 1 ? null : "mac";
  if (/\bLinux\b/.test(userAgent)) return "linux";
  return null;
}

/**
 * Whether the desktop app's version is behind the one everyone is offered
 * (#6593). Plain `1.2.3` versions only (the release assigns them); anything
 * else, such as an unpackaged run's, is never called behind.
 */
export function desktopVersionIsBehind(
  running: string | undefined,
  offered: string | undefined,
): boolean {
  const parts = (version: string | undefined) =>
    /^\d+\.\d+\.\d+$/.test(version ?? "")
      ? (version as string).split(".").map(Number)
      : null;
  const have = parts(running);
  const want = parts(offered);
  if (!have || !want) return false;
  for (let i = 0; i < 3; i += 1) {
    if (have[i] !== want[i]) return (have[i] ?? 0) < (want[i] ?? 0);
  }
  return false;
}

const noSubscribe = () => () => {};

/**
 * This browser's computer, or null on the server, through hydration, on a
 * device the desktop app isn't built for, and inside the desktop app itself.
 * Neither a user agent nor the shell's bridge changes while a page is open,
 * so nothing is subscribed.
 */
export function useDesktopPlatformInBrowser(): DesktopPlatform | null {
  return useSyncExternalStore(
    noSubscribe,
    () =>
      desktopBridge() === null
        ? desktopPlatform(navigator.userAgent, navigator.maxTouchPoints)
        : null,
    () => null,
  );
}

/**
 * The link that downloads the newest installer for a platform
 * (`GET /v1/desktop/downloads/{platform}`), on this environment's API. The
 * same default as the API client (`lib/providers/frapp-client-provider.tsx`).
 */
export function desktopDownloadUrl(platform: DesktopPlatform): string {
  const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
  return `${normalizeApiBaseUrl(api)}/v1/desktop/downloads/${platform}`;
}

/**
 * The account setting that says the member uses the desktop app on a kind of
 * computer (`GET /v1/settings`). A web page can't tell whether an app is
 * installed, so the app sets it itself (`use-desktop-runtime.ts`). Linux has
 * none: its bar always offers the download (#6550).
 */
export const DESKTOP_APP_SETTING = {
  windows: "desktop_app_windows",
  mac: "desktop_app_mac",
} as const satisfies Partial<Record<DesktopPlatform, string>>;

type DesktopAppSetting =
  (typeof DESKTOP_APP_SETTING)[keyof typeof DESKTOP_APP_SETTING];

/** The setting for a kind of computer, or null where the app records none. */
export function desktopAppSettingFor(
  platform: DesktopPlatform,
): DesktopAppSetting | null {
  return platform === "linux" ? null : DESKTOP_APP_SETTING[platform];
}

/** The setting the running desktop app owns, or null on Linux and in a browser. */
export function desktopAppSettingForShell(
  platform: string | undefined,
): DesktopAppSetting | null {
  if (platform === "win32") return DESKTOP_APP_SETTING.windows;
  if (platform === "darwin") return DESKTOP_APP_SETTING.mac;
  return null;
}

export const GET_THE_DESKTOP_APP_DISMISSED_STORAGE_KEY =
  "frapp.web.get-the-desktop-app-dismissed";

const suggestion = createDismissedSuggestion(
  GET_THE_DESKTOP_APP_DISMISSED_STORAGE_KEY,
);

export const dismissGetTheDesktopApp = suggestion.dismiss;
/** True on the server and through hydration, so the bar never flashes in. */
export const useGetTheDesktopAppDismissed = suggestion.useDismissed;
/** Test seam: a fresh page load. */
export const resetGetTheDesktopAppForTests = suggestion.resetForTests;
