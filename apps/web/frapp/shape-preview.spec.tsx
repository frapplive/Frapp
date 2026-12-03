import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { shapeCss } from "./shape-preview";

// The preview's corners-and-spacing switch (#6720). Deleted with it.
const require = createRequire(import.meta.url);
const THEME_CSS = readFileSync(
  require.resolve("@repo/theme/frapp.css"),
  "utf8",
);

describe("shapeCss", () => {
  it("writes nothing for today's tokens", () => {
    expect(shapeCss({ set: "today", roundControls: true })).toBe("");
  });

  it("writes the set over the stylesheet's own variables", () => {
    const css = shapeCss({ set: "tighter", roundControls: false });
    expect(css).toContain("--fr-radius-pane: 14px;");
    expect(css).toContain("--fr-radius-button: 8px;");
    expect(css).toContain("--fr-spacing-window-inset: 8px;");
    expect(css).toContain("--fr-spacing-pane-pad: 24px;");
  });

  it("names only variables the theme declares", () => {
    const css = shapeCss({ set: "flat", roundControls: false });
    const names = [...css.matchAll(/--fr-([a-z-]+):/g)].map(
      (match) => match[1],
    );
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) {
      // The theme declares `--radius-pane`; the new tree's `fr` prefix makes
      // it `--fr-radius-pane` in the built stylesheet.
      expect(THEME_CSS).toContain(`--${name}:`);
    }
  });
});
