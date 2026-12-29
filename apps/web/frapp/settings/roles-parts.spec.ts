import { describe, expect, it } from "vitest";
import { besideAndUnder } from "./roles-parts";

const groups = (...rows: number[]) =>
  rows.map((count, index) => ({
    label: `${index}`,
    entries: Array.from({ length: count }),
  }));
const labels = (some: { label: string }[]) => some.map(({ label }) => label);

describe("besideAndUnder", () => {
  it("puts as many beside as leaves the two about as tall, in order", () => {
    // 6 rows of what it is, and four groups of 5 with their headings: 30.
    const [beside, under] = besideAndUnder(groups(4, 4, 4, 4), 6);
    expect(labels(beside)).toEqual(["0", "1", "2"]);
    expect(labels(under)).toEqual(["3"]);
  });

  it("puts all of them beside something as tall", () => {
    const [beside, under] = besideAndUnder(groups(4, 4), 20);
    expect(labels(beside)).toEqual(["0", "1"]);
    expect(under).toEqual([]);
  });

  it("keeps one long group beside what it is, never under it alone", () => {
    const [beside, under] = besideAndUnder(groups(30), 4);
    expect(labels(beside)).toEqual(["0"]);
    expect(under).toEqual([]);
  });
});
