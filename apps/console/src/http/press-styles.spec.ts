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

describe("the pressed state", () => {
  it.each(PRESSABLE)("%s has an :active rule", (kind) => {
    expect(pressedRules.some((rule) => rule.selectors.some((selector) => bare(selector) === `${kind}:active`))).toBe(true);
  });

  it("changes colour and transform only, so no pressed box changes size", () => {
    for (const rule of pressedRules) expect(rule.body).not.toMatch(/(^|;)\s*(width|height|padding[a-z-]*|margin[a-z-]*|border-width|border-(top|right|bottom|left)-width|font-size)\s*:/);
  });

  it("keeps the working state's size too", () => {
    const working = rules.filter((rule) => rule.selectors.some((selector) => selector.includes(".bsy")));
    expect(working.length).toBeGreaterThan(0);
    for (const rule of working) expect(rule.body).not.toMatch(/(^|;)\s*(width|height|padding[a-z-]*|border-width|font-size)\s*:/);
  });

  it("gives the line a reduced-motion pulse instead of a slide, in the accent and no new colour", () => {
    expect(STYLES).toMatch(/\.ld i\{[^}]*background:var\(--acc\)[^}]*animation:ld-go/);
    expect(STYLES).toMatch(/@media \(prefers-reduced-motion:reduce\)\{\.ld i\{[^}]*animation:ld-pulse/);
  });
});
