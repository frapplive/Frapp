import { describe, expect, it } from "vitest";

import { barsByDay, type DayValues, barsInline, cellBar, dropWord, funnel, dayWord, lineByDay, meter, niceTop, seriesOf, stackedByDay, statTile, tickDays, TICKS_MOST } from "./http/charts.js";

/**
 * The chart kit (#6949): each kind drawn from fixed rows, and the rules it
 * holds every page to. Account names here are made up.
 */

const days = (values: number[], from = 1) => values.map((value, index) => ({ day: `2026-12-${String(from + index).padStart(2, "0")}`, value }));

/** The heights of the bars drawn in a colour class, in order. */
const heights = (html: string, colour: string) => [...html.matchAll(new RegExp(`<rect class="${colour}" x="[^"]+" y="([^"]+)" width="[^"]+" height="([^"]+)"`, "g"))].map((match) => Number(match[2]));
/** Every bar's top and height add to the baseline at 100: bars start at zero. */
const floors = (html: string) => [...html.matchAll(/<rect class="k[w1-4]" x="[^"]+" y="([^"]+)" width="[^"]+" height="([^"]+)"/g)].map((match) => Number(match[1]) + Number(match[2]));

describe("the chart kit", () => {
  it("writes days out and rounds the axis top to 1, 2 or 5 times a power of ten", () => {
    expect(dayWord("2026-12-05")).toBe("Dec 5");
    expect([0, 1, 3, 7, 12, 40, 51, 999].map(niceTop)).toEqual([1, 1, 5, 10, 20, 50, 100, 1000]);
  });

  it("puts at most five ticks under the days, the first and the last among them", () => {
    const thirty = days(Array.from({ length: 30 }, () => 1)).map((row) => row.day);
    const ticks = tickDays(thirty);
    expect(ticks.length).toBe(TICKS_MOST);
    expect(ticks[0]).toBe(thirty[0]);
    expect(ticks.at(-1)).toBe(thirty.at(-1));
    expect(tickDays(thirty.slice(0, 3))).toEqual(thirty.slice(0, 3));
    // A cell per day, so each written day sits under its own bar; a phone hides every other one but the last.
    const html = barsByDay(days(Array.from({ length: 7 }, () => 1), 8), { word: "pull requests merged" });
    const cells = /<div class="ax tk" aria-hidden="true">(.*?)<\/div>/.exec(html)?.[1] ?? "";
    expect(cells).toBe('<span>Dec 8</span><span></span><span class="t2">Dec 10</span><span>Dec 11</span><span></span><span class="t2">Dec 13</span><span>Dec 14</span>');
  });

  it("draws bars from zero, under one axis, with a label that states the fact and the rows as a hidden table", () => {
    const html = barsByDay(days([2, 0, 5, 1]), { word: "pull requests merged" });
    expect(html).toContain('role="img" aria-label="8 pull requests merged over 4 days; most on Dec 3 (5)"');
    expect(heights(html, "kw")).toEqual([40, 100, 20]);
    expect(floors(html).every((floor) => Math.abs(floor - 100) < 0.01)).toBe(true);
    // The day with none still shows, as a grey tick.
    expect(html).toContain('<rect class="k0" x="11.5" y="99" width="7" height="1"/>');
    expect(html).toContain('<span class="num">5</span>');
    expect(html).toContain('<div class="vh"><table><caption>pull requests merged</caption>');
    expect(html).toContain('<tr><th scope="row">Dec 3</th><td>5</td></tr>');
    expect(html).not.toContain('class="lg"');
    expect(html).toMatchSnapshot();
  });

  it("draws a second count beside the first in grey, named in a line rather than a legend", () => {
    const html = barsByDay(days([1, 2]), { word: "issues closed", against: { rows: days([3, 0]), word: "issues opened" } });
    expect(heights(html, "k0").slice(0, 1)).toEqual([60]);
    expect(html).toContain("issues opened</span>");
    expect(html).toContain("3 issues closed over 2 days; most on Dec 2 (2). 3 issues opened over 2 days; most on Dec 1 (3)");
    expect(html).toContain("<tr><th scope=\"row\">Dec 1</th><td>1</td><td>3</td></tr>");
  });

  it("draws an empty period as its frame and No data yet, never as nothing", () => {
    for (const html of [
      barsByDay(days([0, 0, 0]), { word: "pull requests merged" }),
      stackedByDay([], { word: "agent starts" }),
      lineByDay(days([0, 0]), { word: "hours" }),
    ]) {
      expect(html).toContain('<div class="pl" aria-hidden="true">');
      expect(html).toContain("No data yet");
      expect(html).not.toMatch(/<rect class="k[w1-4]"/);
    }
    expect(barsByDay(days([0, 0, 0]), { word: "pull requests merged" })).toContain('aria-label="No pull requests merged over 3 days"');
  });

  it("gives each account its colour on every chart, and folds everyone else into one, so there are never more than four", () => {
    expect(["Frapp Devs Admin", "Burner Account", "Shawn", "Paul Personal", "Evan"].map(seriesOf)).toEqual([1, 2, 3, 4, 4]);
    const rows: DayValues[] = [
      { day: "2026-12-01", values: { "Burner Account": 2, "Frapp Devs Admin": 1, "Paul Personal": 1 } },
      { day: "2026-12-02", values: { Shawn: 3, Evan: 2 } },
    ];
    const html = stackedByDay(rows, { word: "agent starts" });
    expect(new Set([...html.matchAll(/class="(k[1-9])"/g)].map((match) => match[1]))).toEqual(new Set(["k1", "k2", "k3", "k4"]));
    expect(html).toContain('<i class="k4"></i>Other accounts <span class="num">3</span>');
    expect(html).toContain('<i class="k2"></i>Burner Account <span class="num">2</span>');
    expect(html).toContain("9 agent starts over 2 days; most on Dec 2 (5). Most from Shawn (3)");
    expect(floors(html).length).toBe(5);
    // The same account keeps its colour when it is alone on a chart.
    expect(stackedByDay([{ day: "2026-12-01", values: { Shawn: 1 } }], { word: "tool calls" })).toContain('<i class="k3"></i>Shawn');
    expect(html).toContain('<thead><tr><th scope="col">Day</th><th scope="col">Frapp Devs Admin</th><th scope="col">Burner Account</th><th scope="col">Shawn</th><th scope="col">Other accounts</th></tr></thead>');
  });

  it("draws a line over days, a tile with its change, a meter, and a row's small bars", () => {
    expect(lineByDay(days([1, 4, 2]), { word: "hours" })).toContain('<polyline class="ln" vector-effect="non-scaling-stroke" points="16.67,80.00 50.00,20.00 83.33,60.00"/>');
    expect(statTile({ value: "12", word: "Issues closed", delta: 3 })).toContain('<span class="dl up">+3 vs before</span>');
    expect(statTile({ value: "4 h", word: "Median", delta: 2, better: "down" })).toContain('<span class="dl dn">+2 vs before</span>');
    expect(statTile({ value: "0", word: "Issues closed", delta: 0 })).toContain("No change");
    expect(statTile({ value: "0", word: "Issues closed" })).not.toContain('class="dl');
    expect(meter({ used: 1000, of: 4000, said: "$10 of $40" })).toContain('role="img" aria-label="$10 of $40"');
    expect(meter({ used: 1000, of: 4000, said: "" })).toContain('<rect class="k1" x="0" y="0" width="25.00" height="6"/>');
    expect(meter({ used: 5000, of: 4000, said: "" })).toContain('<rect class="k4" x="0" y="0" width="100.00" height="6"/>');
    const inline = barsInline(days([0, 2]), { word: "tool calls", className: "ubar" });
    expect(inline).toContain('aria-label="2 tool calls over 2 days; most on Dec 2 (2)"');
    expect(inline).toContain('<tr><th scope="row">Dec 2</th><td>2</td></tr>');
  });

  it("draws a funnel in its account's colour, with the change written between steps", () => {
    const steps = [
      { word: "Plans", value: 10 },
      { word: "Approved", value: 6 },
      { word: "Merged", value: 0 },
    ];
    const html = funnel(steps, { name: "Burner Account" });
    expect(html).toContain('role="img" aria-label="Burner Account: 10 plans, 6 approved, 0 merged; 0% of plans reached merged"');
    expect(heights(html, "k2")).toEqual([100, 60]);
    expect(html).toContain("<span>−40%</span>");
    expect(html).toContain("<span>−100%</span>");
    expect(html).toContain('<div class="vh"><table><caption>Burner Account</caption>');
    expect(html).toMatchSnapshot();
    expect([dropWord(0, 3), dropWord(4, 4), dropWord(4, 5)]).toEqual(["—", "0%", "+25%"]);
  });

  it("draws an empty funnel as No data yet", () => {
    const html = funnel([{ word: "Plans", value: 0 }], { name: "Shawn" });
    expect(html).toContain('aria-label="Shawn: no data yet"');
    expect(html).toContain("No data yet");
    expect(html).not.toContain("<rect");
  });

  it("draws a count as a bar in its cell, against the most in the column", () => {
    const html = cellBar(3, 4, { name: "Frapp Devs Admin" });
    expect(html).toBe('<span class="mcb"><span class="num">3</span><svg viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true"><rect class="k1" x="0" y="0" width="75.00" height="5"/></svg></span>');
    expect(cellBar(0, 0, { name: "Shawn", text: "—" })).not.toContain("<rect");
  });
});
