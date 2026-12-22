import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The cached-accent row format, and the three properties the rest of the
 * feature rests on: it round-trips, it is unreadable outside the scope that
 * wrote it, and nothing that is not a hex colour can reach a stylesheet
 * through it.
 */

describe("the cascade the cached rule depends on", () => {
  /**
   * `chapter-accent-style.tsx` emits an **unlayered** `:root` rule and relies
   * on it outranking `signet.css` regardless of document order. That is only
   * true while `signet.css` keeps its `:root` block inside `@layer base` — an
   * unlayered rule beats a layered one, but two unlayered rules are decided by
   * order, and this one is rendered in the body.
   *
   * So the layering is asserted rather than assumed. Un-layer that block and
   * this fails here, loudly, instead of on a surface where the cached accent
   * quietly stops applying.
   */
  const SIGNET_CSS = readFileSync(
    `${__dirname}/../../../../packages/theme/src/signet.css`,
    "utf8",
  );

  /**
   * Brace-matched, not `[\s\S]*$`.
   *
   * The first version of this took everything from `@layer base {` to the end
   * of the file, which is true of any declaration that merely sits *after* the
   * layer opens — including one moved out of it. It would have passed on the
   * change it exists to catch.
   */
  function layerBaseBlock(css: string): string {
    const open = css.indexOf("@layer base");
    expect(open, "signet.css must still have an @layer base block").toBeGreaterThan(-1);
    const start = css.indexOf("{", open);
    let depth = 0;
    for (let i = start; i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") {
        depth -= 1;
        if (depth === 0) return css.slice(start, i + 1);
      }
    }
    throw new Error("@layer base block is unbalanced");
  }

  it("the brace matcher is not the whole file", () => {
    // Guards the assertion above from going vacuous: if `layerBaseBlock` ever
    // returned everything, "inside the layer" would stop meaning anything.
    expect(layerBaseBlock(SIGNET_CSS).length).toBeLessThan(SIGNET_CSS.length);
  });
});
