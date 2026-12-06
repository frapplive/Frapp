import { describe, expect, it } from "vitest";

import { PRESSABLE } from "./press-styles.js";
import { STYLES } from "./styles.js";

/**
 * Every kind of control a person presses shows it was pressed in the same
 * frame, with no script (#7022), and pressing it moves nothing.
 */

/** Each innermost rule in the stylesheet, as its selectors and its declarations. */
const rules = [...STYLES.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: (match[1] ?? "").split(/,(?![^(]*\))/).map((one) => one.trim()),
  body: match[2] ?? "",
}));
/** A selector with its `:not()` parts left out: `.btn:not(.off):active` is `.btn:active`. */
const bare = (selector: string) => selector.replace(/:not\([^)]*\)/g, "");
const pressedRules = rules.filter((rule) => rule.selectors.some((selector) => selector.endsWith(":active")));
const pressed = new Set(pressedRules.flatMap((rule) => rule.selectors).map(bare));
/** Every selector the stylesheet gives a hover: each is a control a person presses. */
const hovered = [...new Set(rules.flatMap((rule) => rule.selectors).filter((selector) => selector.endsWith(":hover")).map((selector) => bare(selector).replace(/:hover$/, "")))];
/** What changes a box's size: a pressed or working control may set none of it. */
const SIZE = /(^|;)\s*(width|height|min-width|min-height|max-width|max-height|padding[a-z-]*|margin[a-z-]*|border|border-width|border-(top|right|bottom|left)(-width)?|font-size|font-weight|font|letter-spacing|line-height)\s*:/;

describe("the pressed state", () => {
  it.each(PRESSABLE)("%s has an :active rule", (kind) => {
    expect(pressed.has(`${kind}:active`)).toBe(true);
  });

  it("gives every control with a hover a pressed state too, so a new kind cannot ship without one", () => {
    expect(hovered.length).toBeGreaterThan(20);
    expect(hovered.filter((kind) => !pressed.has(`${kind}:active`))).toEqual([]);
  });

  it("changes colour and transform only, so no pressed box changes size", () => {
    for (const rule of pressedRules) expect(rule.body).not.toMatch(SIZE);
  });

  it("keeps the working state's size too", () => {
    // The moving symbol is a box of its own, laid over the button (below), so its size is not the button's.
    const working = rules.filter((rule) => rule.selectors.some((selector) => selector.includes(".bsy") && !selector.endsWith("::after")));
    expect(working.length).toBeGreaterThan(0);
    for (const rule of working) expect(rule.body).not.toMatch(SIZE);
  });

  describe("the moving symbol inside a pressed button (#7027)", () => {
    const BUTTONS = [".btn", ".ib", ".chip", "button.opt", ".cmp-go"];
    const overlay = rules.filter((rule) => rule.selectors.some((selector) => /\.bsy::after$/.test(selector)) && rule.body.includes("content:"));

    it.each(BUTTONS)("%s draws it as an absolutely placed ::after inside a relatively placed box", (button) => {
      const own = overlay.find((rule) => rule.selectors.includes(`${button}.bsy::after`));
      expect(own?.body).toMatch(/position:absolute/);
      expect(own?.body).toMatch(/top:50%;left:50%/);
      const host = rules.find((rule) => rule.selectors.includes(`${button}.bsy`) && /position:relative/.test(rule.body));
      expect(host).toBeDefined();
    });

    it("turns the way .s.run does, and stands still under reduced motion", () => {
      expect(overlay[0]?.body).toMatch(/animation:s-run /);
      expect(STYLES).toMatch(/@media \(prefers-reduced-motion:reduce\)\{[^{}]*\.btn\.bsy::after[^{}]*\{animation:none\}/);
    });

    it("sets no size on the button itself: only position, colour and the pressed tone", () => {
      const host = rules.filter((rule) => rule.selectors.every((selector) => /\.bsy$/.test(selector)) && /position:relative/.test(rule.body));
      expect(host.length).toBe(1);
      expect(host[0]?.body).toBe("position:relative");
    });
  });

  it("gives the line a reduced-motion pulse instead of a slide, in the accent and no new colour", () => {
    expect(STYLES).toMatch(/\.ld i\{[^}]*background:var\(--acc\)[^}]*animation:ld-go/);
    expect(STYLES).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.ld i\{[^}]*animation:ld-pulse/);
  });
});
