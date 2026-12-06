import { describe, expect, it } from "vitest";

import { frappThemeVars } from "./frapp-css";
import {
  radius,
  scaleForWeb,
  size,
  space,
  type,
  WEB_SCALE,
  WEB_UNSCALED_SIZES,
  webRadius,
  webSize,
  webSpace,
  webType,
} from "./tokens";

// Web and the desktop app draw the new look at 90% (Paul, 2026-12-06, #7025).
describe("web's base scale", () => {
  it("is 90%", () => {
    expect(WEB_SCALE).toBe(0.9);
  });

  it("lands every web length on a whole pixel, and from 8 up on an even one", () => {
    for (const [phone, web] of [
      [space, webSpace],
      [size, webSize],
      [radius, webRadius],
    ] as const) {
      for (const [key, value] of Object.entries(web)) {
        const source = (phone as Record<string, number>)[key]!;
        expect(Number.isInteger(value), key).toBe(true);
        if (source >= 8 && source < radius.full) {
          expect(value % 2, key).toBe(0);
        }
      }
    }
  });

  it("draws each length within a pixel or two of 90%, never larger", () => {
    for (const [phone, web, keep] of [
      [space, webSpace, []],
      [size, webSize, WEB_UNSCALED_SIZES],
      [radius, webRadius, []],
    ] as const) {
      for (const [key, value] of Object.entries(web)) {
        const source = (phone as Record<string, number>)[key]!;
        if ((keep as readonly string[]).includes(key) || source >= radius.full) {
          expect(value, key).toBe(source);
          continue;
        }
        expect(value, key).toBeLessThanOrEqual(source);
        expect(Math.abs(value - source * WEB_SCALE), key).toBeLessThanOrEqual(1);
      }
    }
  });

  it("keeps the touch size, the shell's fold widths and the desktop strip", () => {
    expect(webSize.touch).toBe(44);
    expect(webSize.windowNarrow).toBe(size.windowNarrow);
    expect(webSize.windowRail).toBe(size.windowRail);
    expect(webSize.titleStrip).toBe(size.titleStrip);
  });

  it("keeps a round end round", () => {
    expect(scaleForWeb(radius.full)).toBe(radius.full);
    expect(webRadius.button).toBe(radius.full);
  });

  it("leaves the phone's own values alone", () => {
    expect(size.control).toBe(36);
    expect(type.body.size).toBe(15);
    expect(space[3]).toBe(12);
  });

  it("sets type at about 90%, on whole pixels, never under 11, largest first", () => {
    let last = Infinity;
    for (const [key, role] of Object.entries(webType)) {
      const phone = type[key as keyof typeof type];
      expect(Number.isInteger(role.size), key).toBe(true);
      expect(Number.isInteger(role.lineHeight), key).toBe(true);
      expect(role.size, key).toBeGreaterThanOrEqual(11);
      expect(role.size, key).toBeLessThanOrEqual(phone.size);
      expect(role.size / phone.size, key).toBeGreaterThanOrEqual(0.85);
      expect(role.lineHeight, key).toBeGreaterThan(role.size);
      expect(role.weight, key).toBe(phone.weight);
      expect(role.size, key).toBeLessThanOrEqual(last);
      last = role.size;
    }
    // A step between the label and the meta line, and the meta line and small.
    expect(webType.label.size).toBeGreaterThan(webType.meta.size);
    expect(webType.meta.size).toBeGreaterThan(webType.small.size);
  });

  it("is what frapp.css writes", () => {
    const vars = new Map(
      frappThemeVars().flatMap(([, lines]) => lines.map(([n, v]) => [n, v])),
    );
    expect(vars.get("--spacing-control")).toBe(`${webSize.control}px`);
    expect(vars.get("--spacing-touch")).toBe("44px");
    expect(vars.get("--spacing-3")).toBe(`${webSpace[3]}px`);
    expect(vars.get("--radius-pane")).toBe(`${webRadius.pane}px`);
    expect(vars.get("--text-body")).toBe(`${webType.body.size}px`);
  });
});
