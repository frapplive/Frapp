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
/**
 * Windows' own caption buttons are 46px wide, the strip's full height, with
 * square corners and a 1px glyph (Paul, 2026-12-04: "make the arrows bigger
 * and fit the style of the default OS buttons on the other side"). The
 * arrows take the same shape on Windows and Linux. A Mac has no square
 * buttons in its title bar, so there they stay small rounded squares.
 */
const CAPTION_BUTTON_WIDTH = 46;
/** The arrow glyph, drawn with a 1px line like the window buttons' glyphs. */
const ARROW_GLYPH = 16;

export function arrowButton(platform: NodeJS.Platform): { width: number; height: number; radius: number } {
  return platform === "darwin"
    ? { width: size.titleStrip - space[1.5], height: size.titleStrip - space[1.5], radius: radius.mark }
    : { width: CAPTION_BUTTON_WIDTH, height: TITLE_STRIP_HEIGHT, radius: 0 };
}
/** Each arrow is Lucide's `arrow-left` / `arrow-right`, the web app's set. */
const ARROW_PATHS = {
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  forward: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
} as const;

/**
 * How far in from the left the arrows start: past the traffic lights on a
 * Mac; elsewhere flush with the window's edge, as the caption buttons are
 * flush with the other one.
 */
export function arrowsInset(platform: NodeJS.Platform): number {
  return platform === "darwin" ? TRAFFIC_LIGHT_X + TRAFFIC_LIGHTS_WIDTH + space[4] : 0;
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

/**
 * Every window event after which the web app's view is fitted to the window
 * again. On 12-06 a Windows window that had restarted for an update was left
 * with its view taller than the window, cutting off the composer and the
 * account button until the app restarted again. Refitting only on `resize`
 * is the suspected gap (not reproduced): maximizing, restoring, showing,
 * moving between displays and leaving full screen each refit the view
 * themselves rather than trusting a `resize` to follow.
 */
export const VIEW_LAYOUT_EVENTS = [
  "ready-to-show",
  "resize",
  "resized",
  "moved",
  "maximize",
  "unmaximize",
  "restore",
  "show",
  "enter-full-screen",
  "leave-full-screen",
] as const;

/** How long after an event the view is fitted a second time, once the size has settled. */
export const VIEW_REFIT_DELAY_MS = 50;

type Listen = { on(event: string, listener: () => void): unknown };

/**
 * Keeps the view fitted: `fit` runs at once, on every `VIEW_LAYOUT_EVENTS`
 * event of `win`, on every display change, and once more
 * `VIEW_REFIT_DELAY_MS` after each. Returns what stops the display listener,
 * for the window's `closed`.
 */
export function keepViewFitted(
  win: Listen,
  displays: Listen & { off(event: string, listener: () => void): unknown },
  fit: () => void,
  later: (run: () => void, ms: number) => unknown = setTimeout,
): () => void {
  const layout = (): void => {
    fit();
    later(fit, VIEW_REFIT_DELAY_MS);
  };
  layout();
  for (const event of VIEW_LAYOUT_EVENTS) win.on(event, layout);
  displays.on("display-metrics-changed", layout);
  return () => {
    displays.off("display-metrics-changed", layout);
  };
}

/**
 * Where the web app's view sits in a window whose content is this size.
 *
 * The size is the window's content view's own bounds, in DIPs (#7671: no
 * longer `getContentSize()`, which Windows works out from the frame and
 * can leave short of what is drawn). Electron reports those bounds as whole
 * numbers, so the rounding up is only a guard: should a size ever come in
 * fractional, a view a fraction too big is clipped by its window, where one
 * a fraction too small would show what is behind it.
 */
export function appViewBounds(content: { width: number; height: number }): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  return {
    x: 0,
    y: TITLE_STRIP_HEIGHT,
    width: Math.max(0, Math.ceil(content.width)),
    height: Math.max(0, Math.ceil(content.height - TITLE_STRIP_HEIGHT)),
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
  const box = arrowButton(platform);
  const arrow = (step: "back" | "forward", label: string): string =>
    `<button id="${step}" type="button" disabled aria-label="${label}" title="${label} (${keys[step]})">` +
    `<svg viewBox="0 0 24 24" width="${ARROW_GLYPH}" height="${ARROW_GLYPH}" fill="none" stroke="currentColor" stroke-width="${24 / ARROW_GLYPH}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ARROW_PATHS[step]}</svg>` +
    `</button>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${name}</title>
<style>
  html, body { height: 100%; margin: 0; background: ${WINDOW_BACKGROUND}; overflow: hidden; }
  nav { height: ${TITLE_STRIP_HEIGHT}px; -webkit-app-region: drag; display: flex; align-items: center; padding-left: ${arrowsInset(platform)}px; }
  button { -webkit-app-region: no-drag; width: ${box.width}px; height: ${box.height}px; padding: 0; border: 0; border-radius: ${box.radius}px; background: transparent; color: ${WINDOW_BUTTON_GLYPH}; display: grid; place-items: center; }
  button:hover:not(:disabled) { background: ${color.fillActive}; }
  button:active:not(:disabled) { background: ${color.fillHover}; }
  button:focus-visible { outline: 2px solid ${color.focus}; outline-offset: -2px; }
  button:disabled { color: ${color.textOff}; }
</style>
</head>
<body><nav aria-label="History">${arrow("back", "Back")}${arrow("forward", "Forward")}</nav></body>
</html>`;
}
