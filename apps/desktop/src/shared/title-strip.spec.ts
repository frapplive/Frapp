import { color, size } from "@repo/theme/tokens";
import { describe, expect, it } from "vitest";
import { WINDOW_BACKGROUND } from "./offline-page";
import {
  appViewBounds,
  TITLE_STRIP_HEIGHT,
  titleStripHtml,
  titleStripWindowOptions,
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

  it("is a page that only drags: no icon, no title drawn, no script", () => {
    const html = titleStripHtml("Frapp Staging");
    expect(html).toContain("<title>Frapp Staging</title>");
    expect(html).toContain("-webkit-app-region: drag");
    expect(html).toContain("default-src 'none'");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(titleStripHtml("<b>x")).not.toContain("<b>x");
  });
});
