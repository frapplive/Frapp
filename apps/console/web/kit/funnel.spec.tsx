import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { draw } from "../testing/render.js";
import { Funnel, type FunnelStep } from "./funnel.js";

const STEPS: FunnelStep[] = [
  { key: "plans", word: "Plans", count: 10, drops: [{ key: "plans.waiting_for_yes", word: "Waiting for a yes", count: 3, to: "/metrics?drop=plans.waiting_for_yes", on: false }] },
  { key: "approved", word: "Approved", count: 7, drops: [] },
  {
    key: "built",
    word: "Built",
    count: 7,
    drops: [
      { key: "built.building", word: "Building", count: 2, to: "/metrics?drop=built.building", on: false },
      { key: "built.ended_without_pull:finished", word: "Ended without a pull request: Its session finished with none", count: 1, to: "/metrics?drop=built.ended_without_pull%3Afinished", on: true },
    ],
  },
  { key: "opened", word: "Opened", count: 4, drops: [] },
  { key: "merged", word: "Merged", count: 4, drops: [] },
];

describe("Funnel", () => {
  it("is not drawn with no plan", () => {
    const { container } = draw(
      <>
        <Funnel title="Plans" steps={[]} />
        <Funnel title="Plans" steps={STEPS.map((step) => ({ ...step, count: 0, drops: [] }))} />
      </>,
    );
    expect(container.innerHTML).toBe("");
  });

  it("draws a bar for each step, the first the tallest, with its count and words and no style", () => {
    const { container } = draw(<Funnel title="Plans, followed to their end" steps={STEPS} />);
    expect(screen.getByRole("group", { name: "Plans, followed to their end" })).toBeTruthy();
    const heights = [...container.querySelectorAll("rect.br")].map((bar) => Number(bar.getAttribute("height")));
    expect(heights).toHaveLength(5);
    expect(heights[0]).toBe(Math.max(...heights));
    // From the second step on, a count carries its share of the step before.
    expect([...container.querySelectorAll("text.fv")].map((text) => text.textContent)).toEqual(["10", "7 · 70%", "7 · 100%", "4 · 57%", "4 · 100%"]);
    expect([...container.querySelectorAll("text.fw")].map((text) => text.textContent)).toEqual(["Plans", "Approved", "Built", "Opened", "Merged"]);
    expect(container.innerHTML).not.toContain("style=");
  });

  it("says a bar's count and where the rest went, on pointing and on focus", () => {
    const { container } = draw(<Funnel title="Plans" steps={STEPS} />);
    const bars = screen.getAllByRole("img");
    expect(bars[0]?.getAttribute("aria-label")).toBe("Plans: 10. No further: Waiting for a yes 3");
    expect(bars[1]?.getAttribute("aria-label")).toBe("Approved: 7 · 70%");
    fireEvent.mouseEnter(bars[2]!);
    // The tooltip is drawn inside the svg, over the pointed bar, and the bar goes to full colour.
    const tip = container.querySelector("svg .ftip");
    expect(tip?.getAttribute("aria-hidden")).toBe("true");
    // Centred over the pointed bar's slot (the third of five across 640px), held inside the drawing.
    const [left = NaN] = /translate\(([\d.]+)/.exec(tip?.getAttribute("transform") ?? "")?.slice(1).map(Number) ?? [];
    const width = Number(tip?.querySelector("rect")?.getAttribute("width"));
    expect(left + width / 2).toBeCloseTo(8 + (624 / 5) * 2.5, 0);
    expect(left + width).toBeLessThanOrEqual(640);
    expect(container.querySelector("g.on")).toBe(container.querySelectorAll("rect.br")[2]?.parentElement);
    expect(container.querySelector(".ftip")?.textContent).toBe("Built 7Building 2Ended without a pull request: Its session finished with none 1");
    fireEvent.mouseLeave(container.querySelector(".fbox")!);
    expect(container.querySelector(".ftip")).toBeNull();
    fireEvent.focus(bars[0]!);
    expect(container.querySelector(".ftip")?.textContent).toBe("Plans 10Waiting for a yes 3");
    fireEvent.blur(bars[0]!);
    expect(container.querySelector(".ftip")).toBeNull();
  });

  it("offers the open list's step's reasons as links, then the last bar pointed at", () => {
    draw(<Funnel title="Plans" steps={STEPS} />);
    const reasons = () => screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")]);
    expect(reasons()).toEqual([
      ["Building 2", "/metrics?drop=built.building", null],
      ["Ended without a pull request: Its session finished with none 1", "/metrics?drop=built.ended_without_pull%3Afinished", "page"],
    ]);
    fireEvent.mouseEnter(screen.getAllByRole("img")[0]!);
    expect(reasons()).toEqual([["Waiting for a yes 3", "/metrics?drop=plans.waiting_for_yes", null]]);
    // A bar with no reasons leaves no empty row.
    fireEvent.mouseEnter(screen.getAllByRole("img")[1]!);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws a ghost of the step before behind every bar after the first, and an edge on every bar above zero", () => {
    const { container } = draw(<Funnel title="Plans" steps={STEPS} />);
    const ghosts = [...container.querySelectorAll("rect.gh")];
    const bars = [...container.querySelectorAll("rect.br")];
    expect(ghosts).toHaveLength(4);
    // Each ghost stands as tall as the bar before it, in the next bar's place.
    ghosts.forEach((ghost, index) => {
      expect(ghost.getAttribute("height")).toBe(bars[index]?.getAttribute("height"));
      expect(ghost.getAttribute("x")).toBe(bars[index + 1]?.getAttribute("x"));
    });
    expect(container.querySelectorAll("rect.be")).toHaveLength(5);
  });

  it("says a dash, not a share, after a step of none", () => {
    const { container } = draw(
      <Funnel
        title="Plans"
        steps={[
          { key: "a", word: "A", count: 3, drops: [] },
          { key: "b", word: "B", count: 0, drops: [] },
          { key: "c", word: "C", count: 0, drops: [] },
        ]}
      />,
    );
    expect([...container.querySelectorAll("text.fv")].map((text) => text.textContent)).toEqual(["3", "0 · 0%", "0 · —"]);
  });

});
