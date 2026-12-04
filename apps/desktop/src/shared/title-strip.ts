/**
 * The strip at the top of the window (Paul, 2026-11-30: "I don't like the
 * double frapp icon in top left", then of the whole bar, "really not a fan
 * of this").
 *
 * Windows and macOS draw a title bar with the app's icon and the page title
 * by default, directly above the web app's own top row, which already shows
 * the chapter and where the member is. The shell hides that bar and keeps a
 * thin strip in the app's own colour holding only the window buttons, as
 * Discord does. The web app sits in its own view under the strip, so no page,
 * panel or photo viewer ever has its close button under a window button.
 *
 * His pick over the alternative, the buttons inside the web app's top row
 * (Slack, Notion), which every header in the web app would have to make room
 * for.
 *
 * At its left sit back and forward arrows (Paul, 2026-12-03; `history.ts`),
 * where Slack, Teams and every browser put them: quiet glyphs in the window
 * buttons' colour, greyed while there is nowhere to go.
 */
import { color, radius, size, space } from "@repo/theme/tokens";
import { WINDOW_BACKGROUND } from "./offline-page";

/** Tall enough for Windows' caption buttons and macOS's traffic lights. */
export const TITLE_STRIP_HEIGHT = size.titleStrip;
/**
 * The minimize, maximize and close glyphs: the new Frapp's muted text, as
 * the solid the system is handed (`color.windowButton`, #6447).
 */
export const WINDOW_BUTTON_GLYPH = color.windowButton;

/** Where the traffic lights sit on a Mac (`titleStripWindowOptions`). */
const TRAFFIC_LIGHT_X = 10;
/** The three traffic lights and the gaps between them. */
const TRAFFIC_LIGHTS_WIDTH = 52;
/** One arrow's square: a pointer target that still fits the strip. */
const ARROW_BUTTON = size.titleStrip - space[1.5];
/** Each arrow is Lucide's `arrow-left` / `arrow-right`, the web app's set. */
const ARROW_PATHS = {
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  forward: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
} as const;

/**
 * How far in from the left the arrows start: past the traffic lights on a
 * Mac, and in line with the sidebar's inset elsewhere.
 */
export function arrowsInset(platform: NodeJS.Platform): number {
  return platform === "darwin" ? TRAFFIC_LIGHT_X + TRAFFIC_LIGHTS_WIDTH + space[4] : space[3];
}

/**
 * The window options that swap the system title bar for the strip. The
 * overlay is what keeps the system's own buttons (and Windows' snap layouts)
 * on a window with no title bar.
 */
export function titleStripWindowOptions(platform: NodeJS.Platform): {
  titleBarStyle: "hidden";
  titleBarOverlay: { color: string; symbolColor: string; height: number } | boolean;
  trafficLightPosition?: { x: number; y: number };
} {
  if (platform === "darwin") {
    // The traffic lights are 12px tall; this centres them in the strip.
    return {
      titleBarStyle: "hidden",
      titleBarOverlay: true,
      trafficLightPosition: { x: TRAFFIC_LIGHT_X, y: Math.round((TITLE_STRIP_HEIGHT - 12) / 2) },
    };
  }
  return {
    titleBarStyle: "hidden",
    titleBarOverlay: { color: WINDOW_BACKGROUND, symbolColor: WINDOW_BUTTON_GLYPH, height: TITLE_STRIP_HEIGHT },
  };
}

/** Where the web app's view sits in a window whose content is this size. */
export function appViewBounds(content: { width: number; height: number }): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  return {
    x: 0,
    y: TITLE_STRIP_HEIGHT,
    width: Math.max(0, content.width),
    height: Math.max(0, content.height - TITLE_STRIP_HEIGHT),
  };
}

/**
 * The window's own page: the strip, which drags the window, and the two
 * arrows, which don't. It runs no script of its own; its preload
 * (`preload/strip.ts`) wires the arrows and greys them. Both start greyed,
 * until the main process says where there is to go.
 */
export function titleStripHtml(appName: string, platform: NodeJS.Platform): string {
  const name = appName.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const keys = platform === "darwin" ? { back: "\u2318[", forward: "\u2318]" } : { back: "Alt+Left", forward: "Alt+Right" };
  const arrow = (step: "back" | "forward", label: string): string =>
    `<button id="${step}" type="button" disabled aria-label="${label}" title="${label} (${keys[step]})">` +
    `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ARROW_PATHS[step]}</svg>` +
    `</button>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${name}</title>
<style>
  html, body { height: 100%; margin: 0; background: ${WINDOW_BACKGROUND}; overflow: hidden; }
  nav { height: ${TITLE_STRIP_HEIGHT}px; -webkit-app-region: drag; display: flex; align-items: center; gap: ${space[0.5]}px; padding-left: ${arrowsInset(platform)}px; }
  button { -webkit-app-region: no-drag; width: ${ARROW_BUTTON}px; height: ${ARROW_BUTTON}px; padding: 0; border: 0; border-radius: ${radius.mark}px; background: transparent; color: ${WINDOW_BUTTON_GLYPH}; display: grid; place-items: center; }
  button:hover:not(:disabled) { background: ${color.fillHover}; color: ${color.text}; }
  button:active:not(:disabled) { background: ${color.fillActive}; }
  button:focus-visible { outline: 2px solid ${color.focus}; outline-offset: -2px; }
  button:disabled { color: ${color.textOff}; }
</style>
</head>
<body><nav aria-label="History">${arrow("back", "Back")}${arrow("forward", "Forward")}</nav></body>
</html>`;
}
