import { desktopBridge } from "./bridge";
import { desktopPlatform } from "./get-the-desktop-app";

/**
 * What every analytics event sent from inside the desktop app carries
 * (#6614; Paul, 2026-12-02, on desktop sessions reading as web ones), or
 * `null` in a browser. The shell's version and kind of computer are not
 * personal: they say which copy sent the event.
 */
export function desktopAnalyticsProperties(): {
  client: "desktop";
  desktop_version: string;
  desktop_platform: string;
} | null {
  const bridge = desktopBridge();
  if (bridge === null) return null;
  return {
    client: "desktop",
    desktop_version: bridge.version ?? "unknown",
    // A shell from before #6413 names no platform; its browser engine does.
    desktop_platform: desktopPlatform(navigator.userAgent, 0) ?? "unknown",
  };
}
