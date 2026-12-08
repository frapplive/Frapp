import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { draw } from "../testing/render.js";
import { Chart } from "./chart.js";
import { CHART_HEIGHT, FUNNEL_HEIGHT } from "./chart-size.js";
import { Funnel, type FunnelStep } from "./funnel.js";
import { FIRST_WIDTH } from "./use-width.js";

const STEPS: FunnelStep[] = ["Plans", "Approved", "Built", "Opened", "Merged"].map((word, index) => ({ key: word, word, count: 180 - index * 20, drops: [] }));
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
        <Funnel title="Plans" steps={STEPS} />
        <Chart title="Starts" kind="line" series={["A", "B"]} points={POINTS} />
      </>,
    );
    const [funnel, chart] = container.querySelectorAll("svg[role=group]");
    expect(sized(funnel!)).toEqual([String(FIRST_WIDTH), String(FUNNEL_HEIGHT), `0 0 ${FIRST_WIDTH} ${FUNNEL_HEIGHT}`]);
    expect(sized(chart!)).toEqual([String(FIRST_WIDTH), String(CHART_HEIGHT), `0 0 ${FIRST_WIDTH} ${CHART_HEIGHT}`]);
  });

  it("take the measured width, and again on a resize, with the height fixed", () => {
    const resize = observeWidths(1450.4);
    const { container } = draw(<Funnel title="Plans" steps={STEPS} />);
    const svg = () => container.querySelector("svg[role=group]");
    expect(sized(svg())).toEqual(["1450", "200", "0 0 1450 200"]);
    // A bar is at most 64px wide, however wide the card.
    expect(Math.max(...[...container.querySelectorAll("rect.br")].map((bar) => Number(bar.getAttribute("width"))))).toBe(64);
    expect([...container.querySelectorAll("text.fv")].map((text) => text.textContent)).toEqual(["180", "160 · 89%", "140 · 88%", "120 · 86%", "100 · 83%"]);
    resize(310);
    expect(sized(svg())).toEqual(["310", "200", "0 0 310 200"]);
    // A phone's slots are too narrow for "160 · 89%" beside the next one: the share goes on its own line over the count.
    expect([...container.querySelectorAll("text.fv")].map((text) => text.textContent)).toEqual(["180", "160", "140", "120", "100"]);
    expect([...container.querySelectorAll("text.fs")].map((text) => text.textContent)).toEqual(["89%", "88%", "86%", "83%"]);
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
    const { container } = draw(<Funnel title="Plans" steps={STEPS} />);
    resize(0);
    expect(container.querySelector("svg[role=group]")?.getAttribute("width")).toBe("900");
  });

  // That no style sheet gives them height:auto is src/chart-css.spec.ts, a server spec: the web specs are type-checked without Node's types.
});
