import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CHART_HEIGHT, FUNNEL_HEIGHT } from "../web/kit/chart-size.js";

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
  it("never give a chart's svg height:auto", () => {
    const charts = rules.filter(({ selector }) => /\bsvg\b/.test(selector) && /\.(chart|funnel|fbox)\b/.test(selector));
    expect(charts.length).toBeGreaterThan(0);
    for (const { file, selector, body } of charts) expect(`${file}: ${selector} {${body}}`).not.toMatch(/height\s*:\s*auto/);
  });

  it("give the charts the heights they are drawn at", () => {
    const height = (selector: string) => rules.filter((rule) => rule.selector.split(",").includes(selector)).map((rule) => /height:(\d+)px/.exec(rule.body)?.[1]).filter(Boolean).at(-1);
    expect(height(".chart>svg")).toBe(String(CHART_HEIGHT));
    expect(height(".chart .fbox>svg")).toBe(String(FUNNEL_HEIGHT));
  });
});
