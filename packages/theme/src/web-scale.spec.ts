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
  float,
  webFloat,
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

  it("lands every web length on a whole pixel: its exact 90% if whole, else from 8 up an even one", () => {
    for (const [phone, web] of [
      [space, webSpace],
      [size, webSize],
      [radius, webRadius],
    ] as const) {
      for (const [key, value] of Object.entries(web)) {
        const source = (phone as Record<string, number>)[key]!;
        expect(Number.isInteger(value), key).toBe(true);
        // 90% is a whole pixel exactly when nine tenths of it is.
        const exact = (source * 9) % 10 === 0;
        if (source >= 8 && source < radius.full && !exact) {
          expect(value % 2, key).toBe(0);
        }
      }
    }
  });

  it("draws each length within a pixel of 90%, never larger", () => {
    for (const [phone, web, keep] of [
      [space, webSpace, []],
      [size, webSize, WEB_UNSCALED_SIZES],
      [radius, webRadius, []],
      [float, webFloat, []],
    ] as const) {
      for (const [key, value] of Object.entries(web)) {
        const source = (phone as Record<string, number>)[key]!;
        // A sum of tokens is checked as a sum, below.
        if (key === "sidebarRail") continue;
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

  it("keeps every step of the spacing scale apart", () => {
    const steps = Object.entries(webSpace)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, value]) => value);
    for (let index = 1; index < steps.length; index += 1) {
      expect(steps[index]).toBeGreaterThan(steps[index - 1]!);
    }
    expect(webRadius.tile).toBeLessThan(webRadius.control);
  });

  it("draws the folded sidebar as one control inside its p-2.5 each side", () => {
    expect(webSize.sidebarRail).toBe(webSize.control + 2 * webSpace[2.5]);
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
      expect(role.lineHeight, key).toBe(Math.round(phone.lineHeight * WEB_SCALE));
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
    expect(vars.get("--text-body--line-height")).toBe(`${webType.body.lineHeight}px`);
    expect(vars.get("--spacing-sidebar-rail")).toBe(`${webSize.sidebarRail}px`);
  });
});
