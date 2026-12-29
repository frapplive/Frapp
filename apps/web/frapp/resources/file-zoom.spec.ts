import { describe, expect, it } from "vitest";
import {
  canStep,
  pageInView,
  stepZoom,
  zoomFactor,
  zoomWord,
} from "./file-zoom";

describe("the file viewer's zoom (3C7)", () => {
  it("draws Fit at the measured multiple, and a step at its percentage", () => {
    expect(zoomFactor("fit", 0.8)).toBe(0.8);
    expect(zoomFactor(125, 0.8)).toBe(1.25);
    expect(zoomWord("fit", "Fit")).toBe("Fit");
    expect(zoomWord(125, "Fit")).toBe("125%");
  });

  it("steps from wherever Fit happens to be, so + is always larger", () => {
    // Fit at 83%: + is 90%, − is 75%.
    expect(stepZoom("fit", 0.83, 1)).toBe(90);
    expect(stepZoom("fit", 0.83, -1)).toBe(75);
    expect(stepZoom(100, 1, 1)).toBe(110);
    expect(stepZoom(100, 1, -1)).toBe(90);
  });

  it("stops at the ends", () => {
    expect(stepZoom(400, 1, 1)).toBe(400);
    expect(canStep(400, 1, 1)).toBe(false);
    expect(stepZoom(25, 1, -1)).toBe(25);
    expect(canStep(25, 1, -1)).toBe(false);
    expect(canStep("fit", 1, 1)).toBe(true);
  });

  it("counts the page under the top third of the view", () => {
    const tops = [0, 1000, 2000, 3000];
    expect(pageInView(tops, 0, 900, 4000)).toBe(1);
    expect(pageInView(tops, 699, 900, 4000)).toBe(1);
    expect(pageInView(tops, 700, 900, 4000)).toBe(2);
    expect(pageInView(tops, 3100, 900, 4000)).toBe(4);
  });

  it.each([
    ["a long deck", 10, 700],
    ["one that only just scrolls", 4, 850],
  ])(
    "counts every slide of %s in turn, from the first to the last",
    (_, slides, view) => {
      const tops = Array.from({ length: slides }, (_, at) => 12 + at * 220);
      const column = slides * 220 + 100;
      const seen = new Set<number>();
      let before = 1;
      for (let at = 0; at <= column - view; at++) {
        const page = pageInView(tops, at, view, column);
        expect(page).toBeGreaterThanOrEqual(before);
        before = page;
        seen.add(page);
      }
      expect([...seen]).toEqual(tops.map((_, at) => at + 1));
    },
  );

  it("stays on the first page where all of them fit", () => {
    expect(pageInView([12, 232, 452], 0, 900, 700)).toBe(1);
  });
});
