import { describe, expect, it } from "vitest";
import {
  FREE_MONTHS_WORDS,
  freeMonthsRows,
  hasFreeMonths,
} from "./free-months";

describe("freeMonthsRows", () => {
  it("gives each chapter one row, and the one that brought us in the last", () => {
    expect(
      freeMonthsRows({
        link: null,
        brought: [
          { chapter_id: "c3", name: "Gamma", up_and_running: false },
          { chapter_id: "c2", name: "Beta", up_and_running: true },
          // Past what a chapter gets in a year.
          { chapter_id: "c4", name: "Delta", up_and_running: true },
        ],
        credits: [
          {
            id: "k2",
            reason: "brought",
            other_chapter_id: "c2",
            chapter: "Beta",
            months: 2,
          },
          {
            id: "k3",
            reason: "brought",
            other_chapter_id: null,
            chapter: null,
            months: 2,
          },
          {
            id: "k1",
            reason: "was_brought",
            other_chapter_id: "c1",
            chapter: "Alpha",
            months: 2,
          },
        ],
      }).map(({ title, value }) => [title, value]),
    ).toEqual([
      ["Gamma", "Getting started"],
      ["Beta", "+2 months"],
      ["Delta", "Up and running"],
      ["A chapter", "+2 months"],
      ["Alpha brought you in", "+2 months"],
    ]);
  });

  it("draws nothing with nothing to share, or while offline unread", () => {
    const empty = { link: null, brought: [], credits: [] };
    const drawn = (data: typeof empty | undefined, paused = false) =>
      hasFreeMonths({ data, fetchStatus: paused ? "paused" : "fetching" });
    expect(drawn(undefined)).toBe(true);
    expect(drawn(undefined, true)).toBe(false);
    expect(drawn(empty)).toBe(false);
  });

  it("never says what makes a chapter up and running", () => {
    const said = Object.values(FREE_MONTHS_WORDS)
      .map((word) => (typeof word === "string" ? word : ""))
      .join(" ");
    expect(said).not.toMatch(/member|week|post|limit|up to/i);
  });
});
