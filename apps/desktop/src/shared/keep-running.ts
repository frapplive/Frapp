/**
 * Chromium switches that keep the web app working while its window is put
 * away in the tray or the Dock, so the icon's count and the system
 * notifications keep arriving with no window open (#4842).
 *
 * A put-away window's page is a hidden page. Without these, Chromium treats it
 * as a background tab, and the page only noticed new activity once the window
 * came back (Paul, 2026-12-18: "only after opening the app do notification
 * bubbles or numbers show"):
 *
 * - `disable-renderer-backgrounding`: Chromium drops a renderer with no
 *   visible page to its lowest priority. On macOS that also turns on the
 *   system's App Nap throttling for the process (`base/process/process_mac.cc`
 *   sets the task suppression policy, timer latency tier 5), and a window hidden
 *   in the Dock, or fully covered by another, counts as hidden.
 * - `disable-background-timer-throttling`: a hidden page's timers otherwise run
 *   at most once a second, and once it has been hidden five minutes, at most
 *   once a minute: the realtime connection's heartbeat misses its server's
 *   timeout and the socket drops.
 *
 * Neither changes what the page is told: `document.visibilityState` still
 * reads `hidden` while the window is away, which the web app needs to leave a
 * channel's presence and not mark what arrives as read (ADR-29 decision 6).
 * That is why the window keeps `backgroundThrottling` on, and why
 * `disable-backgrounding-occluded-windows`, which reports a covered window
 * as visible, is not here. Checked on Electron 45 on Linux, 2026-12-18: a page
 * hidden with `win.hide()` read `hidden` with these switches set, and its
 * one-second timers kept firing every second.
 */
export const KEEP_RUNNING_SWITCHES = [
  "disable-renderer-backgrounding",
  "disable-background-timer-throttling",
] as const;
