import { useSyncExternalStore } from "react";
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

/**
 * What the Get the desktop app bar names on each kind of computer, the one
 * table both trees' bars read (today's `get-the-desktop-app-bar.tsx`, the
 * new shell's `frapp/shell/shell-notices.tsx`). Linux (#6550) promises no
 * unread mark: only some Linux desktops draw one.
 */
export const DESKTOP_COMPUTERS: Record<
  DesktopPlatform,
  { name: string; adds: string }
> = {
  windows: { name: "Windows", adds: "See unread messages on your taskbar" },
  mac: { name: "Mac", adds: "See unread messages on your Dock" },
  linux: { name: "Linux", adds: "Keep chat in its own window" },
};

/** The bar's sentence: what the app adds, and whether it's had or offered. */
export function desktopAppLine(
  platform: DesktopPlatform,
  hasApp: boolean,
  appName: string,
): string {
  return `${DESKTOP_COMPUTERS[platform].adds} and get notifications ${
    hasApp ? "in" : "with"
  } the ${appName} desktop app.`;
}

/**
 * What the bar offers, or null for no bar (#6423, #6491). Held while the
 * account's settings are read, so Download never flips to Open in view (a
 * failed read falls back to Download). An account that uses the app on this
 * kind of computer gets Open; otherwise Download, only once a version is out
 * for it, so the bar never offers a dead link.
 */
export function desktopBarOffer(input: {
  platform: DesktopPlatform;
  settingsPending: boolean;
  settings: Partial<Record<DesktopAppSetting, unknown>> | null | undefined;
  downloads: Partial<Record<DesktopPlatform, unknown>> | undefined;
}): { hasApp: boolean; released: boolean } | null {
  if (input.settingsPending) return null;
  const setting = desktopAppSettingFor(input.platform);
  const hasApp = setting !== null && input.settings?.[setting] === true;
  const released = Boolean(input.downloads?.[input.platform]);
  return hasApp || released ? { hasApp, released } : null;
}

/**
 * The channel in view, for Open in the desktop app to land on, read at the
 * press: chat's `?channel=` on `/chat`, and on `/messages`, where the new
 * Frapp opens a direct conversation.
 */
export function desktopOpenChannel(): string | null {
  const { pathname, search } = window.location;
  return pathname === "/chat" || pathname === "/messages"
    ? new URLSearchParams(search).get("channel")
    : null;
}
