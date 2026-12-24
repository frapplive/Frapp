import { describe, expect, it } from "vitest";
import { FREE_MONTHS_WORDS, freeMonthsRows } from "./free-months";

const now = new Date("2027-11-10T16:00:00.000Z");

describe("freeMonthsRows", () => {
  it("gives each chapter one row, and the one that brought us in the last", () => {
    expect(
      freeMonthsRows(
        {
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
              active_through: "2028-01-31",
            },
            {
              id: "k3",
              reason: "brought",
              other_chapter_id: null,
              chapter: null,
              months: 2,
              active_through: null,
            },
            {
              id: "k1",
              reason: "was_brought",
              other_chapter_id: "c1",
              chapter: "Alpha",
              months: 2,
              active_through: "2027-11-30",
            },
          ],
        },
        now,
      ).map(({ title, meta, value }) => [title, meta, value]),
    ).toEqual([
      ["Gamma", undefined, "Getting started"],
      ["Beta", "Active through January 31, 2028", "+2 months"],
      ["Delta", undefined, "Up and running"],
      ["A chapter", undefined, "+2 months"],
      ["Alpha brought you in", "Active through November 30", "+2 months"],
    ]);
  });

  it("never says what makes a chapter up and running", () => {
    const said = Object.values(FREE_MONTHS_WORDS)
      .map((word) => (typeof word === "string" ? word : ""))
      .join(" ");
    expect(said).not.toMatch(/member|week|post|limit|up to/i);
  });
});
