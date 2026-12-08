import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { barsHeight, BARS_SHOWN, CHART_HEIGHT, FUNNEL_HEIGHT } from "../web/kit/chart-size.js";

// The React pages' kit charts (web/kit/chart.tsx, funnel.tsx) draw at their box's real width and a
// fixed height. height:auto on their svg would scale the drawing, text and all, with the card again:
// a 1,450px card drew 15px numbers 35px tall (#7388). The heights are said in CSS too, because the
// console's icon rule (base.css) gives every svg 18px; this spec holds the two in step.
const folder = join(import.meta.dirname, "..", "web", "styles");
const rules = readdirSync(folder)
  .filter((name) => name.endsWith(".css"))
  .flatMap((file) =>
    [...readFileSync(join(folder, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector = "", body = ""]) => ({
      file,
      selector: selector.trim(),
      body,
    })),
  );

describe("the console's style sheets", () => {
  it("never give an svg height:auto", () => {
    // Any svg, not only today's two charts: a new kit chart styled height:auto would scale with its card the same way.
    const svgs = rules.filter(({ selector }) => /\bsvg\b/.test(selector));
    expect(svgs.length).toBeGreaterThan(0);
    for (const { file, selector, body } of svgs) expect(`${file}: ${selector} {${body}}`).not.toMatch(/(^|;)\s*height\s*:\s*auto/);
  });

  it("give the charts the heights they are drawn at", () => {
    const height = (selector: string) => rules.filter((rule) => rule.selector.split(",").includes(selector)).map((rule) => /(?:^|;)\s*height\s*:\s*(\d+)px/.exec(rule.body)?.[1]).filter(Boolean).at(-1);
    expect(height(".chart>svg")).toBe(String(CHART_HEIGHT));
    expect(height(".chart .fbox>svg")).toBe(String(FUNNEL_HEIGHT));
    // Bars grow a row a bar, so each count has its own height.
    for (let n = 1; n <= BARS_SHOWN; n += 1) expect([n, height(`.bars>svg.r${n}`)]).toEqual([n, String(barsHeight(n))]);
  });
});
