import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { draw } from "../testing/render.js";
import { Bars } from "./bars.js";
import { Chart } from "./chart.js";
import { barsHeight, CHART_HEIGHT } from "./chart-size.js";
import { FIRST_WIDTH } from "./use-width.js";

const STAGES = ["Waiting for a yes", "Building to pull request", "Pull request open to merged"].map((label, index) => ({
  key: label,
  label,
  ms: (index + 1) * 600_000,
  slowMs: (index + 2) * 900_000,
  said: `${(index + 1) * 10} minutes`,
  bad: false,
  tip: "Slowest tenth",
}));
const POINTS = Array.from({ length: 30 }, (_, index) => ({ label: `December ${index + 1}`, values: { A: index % 7, B: (index * 3) % 5 } }));

/** A ResizeObserver the test drives: `resize(px)` tells every observed box it is now that wide. */
function observeWidths(first: number) {
  const watchers: ResizeObserverCallback[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        watchers.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: first } as DOMRect);
  return (px: number) => act(() => watchers.forEach((watch) => watch([{ contentRect: { width: px } } as ResizeObserverEntry], {} as ResizeObserver)));
}

/** An svg's size as its attributes say, and its viewBox. */
const sized = (svg: Element | null) => [svg?.getAttribute("width"), svg?.getAttribute("height"), svg?.getAttribute("viewBox")];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("kit charts draw at their box's real width, never scaled to the card", () => {
  it("draw at the first width where nothing measures the box", () => {
    const { container } = draw(
      <>
        <Bars title="Stages" bars={STAGES} />
        <Chart title="Merged" kind="bar" stacked series={["A", "B"]} points={POINTS} />
      </>,
    );
    const [bars, chart] = container.querySelectorAll("svg[role=group]");
    expect(sized(bars!)).toEqual([String(FIRST_WIDTH), String(barsHeight(3)), `0 0 ${FIRST_WIDTH} ${barsHeight(3)}`]);
    expect(sized(chart!)).toEqual([String(FIRST_WIDTH), String(CHART_HEIGHT), `0 0 ${FIRST_WIDTH} ${CHART_HEIGHT}`]);
  });

  it("take the measured width, and again on a resize, with the height fixed", () => {
    const resize = observeWidths(1450.4);
    const { container } = draw(<Chart title="Merged" kind="bar" stacked series={["A", "B"]} points={POINTS} bands={[{ series: "A", from: 3, to: 5.5, said: "A out of usage" }]} />);
    const svg = () => container.querySelector("svg[role=group]");
    expect(sized(svg())).toEqual(["1450", "180", "0 0 1450 180"]);
    // A stacked bar is at most 60% of its day's slot, however wide the card: 30 days in 1,434px.
    const widths = [...container.querySelectorAll("rect.br")].map((bar) => Number(bar.getAttribute("width")));
    expect(Math.max(...widths)).toBeCloseTo((1434 / 30) * 0.6, 3);
    // A band spans its days at the real width: 2.5 days of 47.8px.
    expect(Number(container.querySelector(".band rect")?.getAttribute("width"))).toBeCloseTo((1434 / 30) * 2.5, 3);
    resize(310);
    expect(sized(svg())).toEqual(["310", "180", "0 0 310 180"]);
    expect(Math.max(...[...container.querySelectorAll("rect.br")].map((bar) => Number(bar.getAttribute("width"))))).toBeCloseTo((294 / 30) * 0.6, 3);
  });

  it("clip the chart's lines to its plot and date its steps without crowding", () => {
    observeWidths(1450);
    const { container } = render(<Chart title="Starts" kind="line" series={["A", "B"]} points={POINTS} />);
    const clip = container.querySelector("clipPath");
    expect(clip?.id).toBeTruthy();
    expect(container.querySelector(`g[clip-path="url(#${clip?.id})"] polyline`)).toBeTruthy();
    const dates = [...container.querySelectorAll("text.dt")].map((text) => text.textContent);
    expect(dates[0]).toBe("December 1");
    expect(dates.at(-1)).toBe("December 30");
    expect(dates.length).toBeLessThanOrEqual(Math.floor(1434 / 100));
  });

  it("keep their last width when the box measures zero, as a hidden card does", () => {
    const resize = observeWidths(900);
    const { container } = draw(<Chart title="Merged" kind="bar" stacked series={["A", "B"]} points={POINTS} />);
    resize(0);
    expect(container.querySelector("svg[role=group]")?.getAttribute("width")).toBe("900");
  });

  // That no style sheet gives them height:auto is src/chart-css.spec.ts, a server spec: the web specs are type-checked without Node's types.
});
