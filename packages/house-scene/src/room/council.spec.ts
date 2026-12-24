import { describe, expect, it } from "vitest";
import { cardOf } from "./council";

/** Every letter half as wide as it is tall. */
const wide = (text: string) => text.length / 2;
const card = (title: string, name: string) => cardOf({ title, name }, wide);
const LONG = "Vice President of Recruitment and Public Relations";

describe("your card", () => {
  it("has your title under your name, on a card that is as tall as ever", () => {
    const { lines, tall } = card("President", "Casey Cartwright");
    expect(lines.map(({ text }) => text)).toEqual([
      "President",
      "Casey Cartwright",
    ]);
    expect(tall).toBe(14);
  });

  it("grows for a second line, of the name or of the title", () => {
    const name = card("President", "Alexandria Montgomery-Fitz");
    expect(name.lines).toHaveLength(3);
    const title = card(LONG, "Casey");
    expect(title.lines).toHaveLength(3);
    const both = card(LONG, "Alexandria Montgomery-Fitz");
    expect(both.lines).toHaveLength(3);
    for (const { tall } of [name, title, both]) {
      expect(tall).toBeGreaterThan(14);
      // The places down the table stand just over this.
      expect(tall).toBeLessThan(19.8);
    }
  });

  it.each([
    ["", "Casey"],
    [LONG, ""],
    [LONG, "Alexandria Montgomery-Fitzgerald III"],
    ["x".repeat(40), "y".repeat(80)],
  ])("keeps every line on it, one over the other (%s, %s)", (title, name) => {
    const { lines, tall } = card(title, name);
    lines.forEach(({ text, size, y }, i) => {
      expect(wide(text) * size).toBeLessThanOrEqual(40.001);
      expect(size).toBeGreaterThanOrEqual(3.3);
      const over = lines[i + 1]?.y ?? tall - 2.2;
      expect(over - y).toBeGreaterThan(size * 0.72);
    });
  });
});
