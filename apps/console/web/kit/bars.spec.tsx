import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { draw } from "../testing/render.js";
import { Bars, type Bar } from "./bars.js";
import { Chart } from "./chart.js";
import { barsHeight, BARS_SHOWN } from "./chart-size.js";
import { FIRST_WIDTH } from "./use-width.js";

const bar = (label: string, ms: number, bad = false): Bar => ({ key: label, label, ms, said: `${ms} ms`, bad, tip: `worst ${ms * 2} ms · 3 reads a load · 4 loads` });
const BARS = [bar("/issues/:n", 1_400, true), bar("/inbox.json", 600), bar("/health.json", 120)];

function measureAt(px: number) {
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
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: px } as DOMRect);
  return (next: number) => act(() => watchers.forEach((watch) => watch([{ contentRect: { width: next } } as ResizeObserverEntry], {} as ResizeObserver)));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const svgOf = (container: HTMLElement) => container.querySelector("svg[role=group]");

describe("Bars", () => {
  it("draws one bar a row at the box's real width, a row higher for each bar, never a scaled viewBox", () => {
    const resize = measureAt(900);
    const { container } = draw(<Bars title="Median time" bars={BARS} goal={300} goalLabel="Goal 300 ms" />);
    expect([svgOf(container)?.getAttribute("width"), svgOf(container)?.getAttribute("height"), svgOf(container)?.getAttribute("viewBox")]).toEqual(["900", String(barsHeight(3)), `0 0 900 ${barsHeight(3)}`]);
    // The style sheet gives each count its own height (kit.css `.bars>svg.rN`).
    expect(svgOf(container)?.getAttribute("class")).toBe("r3");
    expect([...container.querySelectorAll("text.bn")].map((text) => text.textContent)).toEqual(["/issues/:n", "/inbox.json", "/health.json"]);
    expect([...container.querySelectorAll("text.bv")].map((text) => text.textContent)).toEqual(["1400 ms", "600 ms", "120 ms"]);
    // Past the bad line it is drawn in the bad colour.
    expect([...container.querySelectorAll("g.bad text.bn")].map((text) => text.textContent)).toEqual(["/issues/:n"]);
    // The longest bar reaches the end of the room; the others are in proportion.
    const widths = () => [...container.querySelectorAll("rect.br")].map((rect) => Number(rect.getAttribute("width")));
    const [longest, middle] = widths();
    expect(middle! / longest!).toBeCloseTo(600 / 1_400, 2);
    resize(400);
    expect(svgOf(container)?.getAttribute("width")).toBe("400");
    expect(widths()[0]).toBeLessThan(longest!);
  });

  it("marks the goal with a dashed line at its place, and its words", () => {
    const { container } = draw(<Bars title="Median time" bars={[bar("/a", 600)]} goal={300} goalLabel="Goal 300 ms" />);
    const goal = container.querySelector("line.goal");
    const start = Number(container.querySelector("rect.br")?.getAttribute("x"));
    const end = start + Number(container.querySelector("rect.br")?.getAttribute("width"));
    // 300 is half of 600: the goal line is half way along the bar.
    expect(Number(goal?.getAttribute("x1"))).toBeCloseTo(start + (end - start) / 2, 0);
    expect(container.querySelector("text.gl")?.textContent).toBe("Goal 300 ms");
    expect(svgOf(container)?.getAttribute("width")).toBe(String(FIRST_WIDTH));
  });

  it("says a bar's worst, reads and loads on hover or focus, and to a screen reader", () => {
    const { container } = draw(<Bars title="Median time" bars={BARS} goal={300} goalLabel="Goal 300 ms" />);
    expect(container.querySelector(".tip")).toBeNull();
    const row = screen.getByRole("img", { name: "/inbox.json: 600 ms, worst 1200 ms · 3 reads a load · 4 loads" });
    fireEvent.mouseEnter(row);
    expect([...container.querySelectorAll(".tip text")].map((text) => text.textContent)).toEqual(["/inbox.json 600 ms", "worst 1200 ms · 3 reads a load · 4 loads"]);
    fireEvent.mouseLeave(svgOf(container)!);
    expect(container.querySelector(".tip")).toBeNull();
    fireEvent.focus(screen.getByRole("img", { name: /^\/health\.json/ }));
    expect(container.querySelector(".tip text")?.textContent).toBe("/health.json 120 ms");
    expect(screen.getByRole("img", { name: /^\/health\.json/ }).getAttribute("tabindex")).toBe("0");
  });

  it("draws nothing with no bars, and at most twelve", () => {
    expect(draw(<Bars title="Median time" bars={[]} goal={300} goalLabel="Goal 300 ms" />).container.querySelector("svg")).toBeNull();
    const many = Array.from({ length: 20 }, (_, index) => bar(`/p${index}`, 100 + index));
    const { container } = draw(<Bars title="Median time" bars={many} goal={300} goalLabel="Goal 300 ms" />);
    expect(container.querySelectorAll("rect.br")).toHaveLength(BARS_SHOWN);
  });

  it("writes no style into the page", () => {
    const { container } = draw(<Bars title="Median time" bars={BARS} goal={300} goalLabel="Goal 300 ms" />);
    fireEvent.mouseEnter(screen.getAllByRole("img")[0]!);
    expect(container.innerHTML).not.toMatch(/\sstyle=/);
  });
});

describe("Chart's goal", () => {
  it("is a dashed line across the plot at its value, with its words", () => {
    const { container } = draw(<Chart title="Median" kind="line" series={["Median ms"]} points={[{ label: "12:00 PM", values: { "Median ms": 600 } }, { label: "12:05 PM", values: { "Median ms": 150 } }]} goal={{ value: 300, label: "Goal 300 ms" }} />);
    const goal = container.querySelector("line.goal");
    expect(goal?.getAttribute("y1")).toBe(goal?.getAttribute("y2"));
    // Half of the top value: half way down the plot (12 from the top, 156 the floor).
    expect(Number(goal?.getAttribute("y1"))).toBeCloseTo(12 + (156 - 12) / 2, 0);
    expect(container.querySelector("text.gl")?.textContent).toBe("Goal 300 ms");
  });

  it("keeps the goal in sight when every value is under it", () => {
    const { container } = draw(<Chart title="Median" kind="line" series={["Median ms"]} points={[{ label: "12:00 PM", values: { "Median ms": 40 } }]} goal={{ value: 300, label: "Goal 300 ms" }} />);
    expect(Number(container.querySelector("line.goal")?.getAttribute("y1"))).toBeGreaterThan(12);
  });
});
