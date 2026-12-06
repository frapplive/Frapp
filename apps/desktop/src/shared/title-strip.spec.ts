import { color, size } from "@repo/theme/tokens";
import { describe, expect, it } from "vitest";
import { WINDOW_BACKGROUND } from "./offline-page";
import {
  appViewBounds,
  arrowButton,
  arrowsInset,
  TITLE_STRIP_HEIGHT,
  titleStripHtml,
  titleStripWindowOptions,
  VIEW_LAYOUT_EVENTS,
  WINDOW_BUTTON_GLYPH,
} from "./title-strip";

describe("the window's title strip", () => {
  it("puts the web app under the strip, filling the rest of the window", () => {
    expect(appViewBounds({ width: 1200, height: 800 })).toEqual({
      x: 0,
      y: TITLE_STRIP_HEIGHT,
      width: 1200,
      height: 800 - TITLE_STRIP_HEIGHT,
    });
  });

  it("fits the view again on every event that can change the window's size, not only resize", () => {
    // Windows can maximize, restore or show a window without a resize that
    // reports its new size; a view left at the old size runs past the
    // window's bottom and hides the composer (12-06).
    for (const event of ["resize", "maximize", "unmaximize", "restore", "show", "leave-full-screen"]) {
      expect(VIEW_LAYOUT_EVENTS).toContain(event);
    }
  });

  it("never gives the view a negative size while a window is collapsing", () => {
    expect(appViewBounds({ width: 0, height: 10 })).toEqual({ x: 0, y: TITLE_STRIP_HEIGHT, width: 0, height: 0 });
  });

  it("hides the system title bar and keeps the system's window buttons, in the app's colour", () => {
    expect(titleStripWindowOptions("win32")).toEqual({
      titleBarStyle: "hidden",
      titleBarOverlay: { color: WINDOW_BACKGROUND, symbolColor: color.windowButton, height: TITLE_STRIP_HEIGHT },
    });
  });

  it("draws the window buttons and sizes the strip from the new tokens", () => {
    expect(WINDOW_BUTTON_GLYPH).toBe(color.windowButton);
    expect(TITLE_STRIP_HEIGHT).toBe(size.titleStrip);
    expect(WINDOW_BACKGROUND).toBe(color.ground);
  });

  it("centres the traffic lights in the strip on a Mac", () => {
    const options = titleStripWindowOptions("darwin");
    expect(options.titleBarStyle).toBe("hidden");
    expect(options.trafficLightPosition).toEqual({ x: 10, y: 9 });
  });

  it("is a page that drags, with no icon, no title drawn and no script of its own", () => {
    const html = titleStripHtml("Frapp Staging", "win32");
    expect(html).toContain("<title>Frapp Staging</title>");
    expect(html).toContain("-webkit-app-region: drag");
    expect(html).toContain("default-src 'none'");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(titleStripHtml("<b>x", "win32")).not.toContain("<b>x");
  });

  it("draws back and forward arrows that start greyed and don't drag the window", () => {
    const html = titleStripHtml("Frapp", "win32");
    expect(html).toMatch(/<button id="back" type="button" disabled aria-label="Back" title="Back \(Alt\+Left\)">/);
    expect(html).toMatch(/<button id="forward" type="button" disabled aria-label="Forward" title="Forward \(Alt\+Right\)">/);
    expect(html).toContain("-webkit-app-region: no-drag");
    expect(titleStripHtml("Frapp", "darwin")).toContain('title="Back (\u2318[)"');
  });

  it("starts the arrows past the traffic lights on a Mac, and flush with the edge elsewhere", () => {
    expect(arrowsInset("darwin")).toBeGreaterThan(10 + 52);
    expect(arrowsInset("win32")).toBe(0);
  });

  it("shapes the arrows like Windows' own caption buttons: 46px wide, full height, square", () => {
    expect(arrowButton("win32")).toEqual({ width: 46, height: TITLE_STRIP_HEIGHT, radius: 0 });
    expect(arrowButton("linux")).toEqual(arrowButton("win32"));
    const html = titleStripHtml("Frapp", "win32");
    expect(html).toContain(`width: 46px; height: ${TITLE_STRIP_HEIGHT}px;`);
    expect(html).toContain('width="16" height="16"');
    expect(html).toContain('stroke-width="1.5"');
  });
});
