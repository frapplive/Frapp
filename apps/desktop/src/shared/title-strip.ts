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
 */
import { color, size } from "@repo/theme/tokens";
import { WINDOW_BACKGROUND } from "./offline-page";

/** Tall enough for Windows' caption buttons and macOS's traffic lights. */
export const TITLE_STRIP_HEIGHT = size.titleStrip;
/**
 * The minimize, maximize and close glyphs: the new Frapp's muted text, as
 * the solid the system is handed (`color.windowButton`, #6447).
 */
export const WINDOW_BUTTON_GLYPH = color.windowButton;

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
      trafficLightPosition: { x: 10, y: Math.round((TITLE_STRIP_HEIGHT - 12) / 2) },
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
 * The window's own page: nothing but the strip, which drags the window. It
 * runs no script and loads nothing.
 */
export function titleStripHtml(appName: string): string {
  const name = appName.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${name}</title>
<style>
  html, body { height: 100%; margin: 0; background: ${WINDOW_BACKGROUND}; overflow: hidden; }
  div { height: ${TITLE_STRIP_HEIGHT}px; -webkit-app-region: drag; }
</style>
</head>
<body><div></div></body>
</html>`;
}
