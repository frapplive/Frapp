import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Chart, type ChartPoint } from "./chart.js";

const POINTS: ChartPoint[] = [
  { label: "December 4", values: { "Frapp Devs Admin": 4, "Burner Account": 1 } },
  { label: "December 5", values: { "Frapp Devs Admin": 2 } },
  { label: "December 6", values: { "Frapp Devs Admin": 8, "Burner Account": 3 } },
];
const SERIES = ["Frapp Devs Admin", "Burner Account"];

describe("Chart", () => {
  it("is not drawn with nothing to plot", () => {
    const { container } = render(
      <>
        <Chart title="Starts" kind="line" series={SERIES} points={[]} />
        <Chart title="Starts" kind="bar" series={[]} points={POINTS} />
      </>,
    );
    expect(container.innerHTML).toBe("");
  });

  it("draws a line for each series, with every length an attribute and no style", () => {
    const { container } = render(<Chart title="Starts by day" kind="line" series={SERIES} points={POINTS} />);
    expect(screen.getByRole("group", { name: "Starts by day" })).toBeTruthy();
    const lines = [...container.querySelectorAll("polyline")];
    expect(lines.map((line) => line.getAttribute("class"))).toEqual(["ln k1", "ln k2"]);
    // Three steps each; a day a series has no number for is drawn at zero.
    expect(lines.map((line) => line.getAttribute("points")?.split(" ").length)).toEqual([3, 3]);
    expect(container.innerHTML).not.toContain("style=");
  });

  it("draws a bar for each series at each step", () => {
    const { container } = render(<Chart title="Starts by day" kind="bar" series={SERIES} points={POINTS} />);
    expect(container.querySelectorAll("rect.br")).toHaveLength(6);
    expect(container.querySelector("polyline")).toBeNull();
    // The tallest number fills the height; a missing one has none.
    const heights = [...container.querySelectorAll("rect.br")].map((bar) => Number(bar.getAttribute("height")));
    expect(Math.max(...heights)).toBe(heights[4]);
    expect(heights[3]).toBe(0);
  });

  it("shows a step's numbers in a tooltip while the pointer or the keyboard is on it", () => {
    const { container } = render(<Chart title="Starts by day" kind="line" series={SERIES} points={POINTS} />);
    expect(container.querySelector(".tip")).toBeNull();
    const steps = container.querySelectorAll("rect.hit");
    fireEvent.mouseEnter(steps[2] as Element);
    expect([...container.querySelectorAll(".tip text")].map((text) => text.textContent)).toEqual(["December 6", "Frapp Devs Admin 8", "Burner Account 3"]);
    fireEvent.mouseLeave(container.querySelector("svg") as Element);
    expect(container.querySelector(".tip")).toBeNull();
    fireEvent.focus(steps[1] as Element);
    expect(container.querySelector(".tip")?.textContent).toContain("December 5");
    // The same numbers are a step's name for a screen reader.
    expect(steps[1]?.getAttribute("aria-label")).toBe("December 5: Frapp Devs Admin 2, Burner Account 0");
  });

  it("filters a series out and back in with its chip, and the others keep their colours", () => {
    const { container } = render(<Chart title="Starts by day" kind="line" series={SERIES} points={POINTS} />);
    const admin = screen.getByRole("button", { name: "Frapp Devs Admin" });
    expect(admin.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(admin);
    expect(admin.getAttribute("aria-pressed")).toBe("false");
    expect([...container.querySelectorAll("polyline")].map((line) => line.getAttribute("class"))).toEqual(["ln k2"]);
    fireEvent.mouseEnter(container.querySelectorAll("rect.hit")[0] as Element);
    expect([...container.querySelectorAll(".tip text")].map((text) => text.textContent)).toEqual(["December 4", "Burner Account 1"]);
    fireEvent.click(admin);
    expect(container.querySelectorAll("polyline")).toHaveLength(2);
  });

  it("draws no filter for a single series", () => {
    render(<Chart title="Calls" kind="bar" series={["Calls"]} points={[{ label: "December 4", values: { Calls: 9 } }]} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
