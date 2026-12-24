import { describe, expect, it } from "vitest";
import { characters, onPennants, spell, wordsOf, written } from "./letters";

const read = (letters: { character: string }[]) =>
  letters.map(({ character }) => character).join("");

describe("the name on the wall", () => {
  it("leaves what was typed up, and hangs what is new one after another", () => {
    const before = spell([], "Kappa", 1).letters;
    const { letters, fallen } = spell(before, "Kappa Tau", 5);
    expect(letters.slice(0, 5)).toEqual(before);
    expect(letters.slice(5).map(({ born }) => born)).toEqual([
      5, 5.03, 5.06, 5.09,
    ]);
    expect(fallen).toEqual([]);
  });

  it("is all up soon after the pick, however long it is", () => {
    const { letters } = spell([], "University Interfraternity Council", 5);
    const born = letters.map(({ born }) => born);
    expect(Math.max(...born) - 5).toBeLessThan(0.6);
    expect(born).toEqual([...born].sort((a, b) => a - b));
  });

  it("drops what was deleted, but not the spaces", () => {
    const { letters } = spell([], "Kappa Tau", 1);
    const { letters: left, fallen } = spell(letters, "Kappa", 3);
    expect(read(left)).toBe("Kappa");
    expect(read(fallen)).toBe("Tau");
    expect(fallen.every(({ fell }) => fell === 3)).toBe(true);
  });

  it("hangs a letter and its accent, or a joined emoji, as one piece", () => {
    expect(characters("e\u0301a")).toHaveLength(2);
    expect(characters("👩‍🎓")).toHaveLength(1);
  });

  it("hangs one word a line at most, whatever the spaces", () => {
    const { letters } = spell([], "  Kappa   Tau ", 1);
    expect(wordsOf(letters).map(read)).toEqual(["Kappa", "Tau"]);
  });

  it("cuts a name no wall could hold", () => {
    expect(spell([], "a".repeat(200), 1).letters).toHaveLength(64);
  });
});

describe("what is hung a pennant to a letter", () => {
  it.each([
    ["Phi Beta Sigma Fraternity, Inc.", "Phi Beta Sigma Fraternity Inc"],
    ["Cyprus-Rhodes", "Cyprus Rhodes"],
    ["S.A.E. & Friends' Club", "SAE & Friends Club"],
    ["\u03a3\u03a6\u0395 '26", "\u03a3\u03a6\u0395 26"],
    ["Jose\u0301", "Jose\u0301"],
    ["...", ""],
  ])("of %s is %s", (name, hung) => {
    expect(read(spell([], onPennants(name), 1).letters)).toBe(hung);
  });
});

describe("something written in a given space", () => {
  /** Every letter half as wide as it is tall. */
  const wide = (text: string) => characters(text).length / 2;
  const write = (text: string, two = true) =>
    written(text, wide, { room: 40, largest: 6, smallest: 4, two });

  it("is as large as it may be, and smaller when it is longer", () => {
    expect(write("Casey")).toEqual({ lines: ["Casey"], size: 6 });
    expect(write("Casey Cartwright")).toEqual({
      lines: ["Casey Cartwright"],
      size: 5,
    });
  });

  it("takes a second line before it is too small to read", () => {
    const { lines, size } = write("Alexandria Montgomery-Fitz");
    expect(lines).toEqual(["Alexandria", "Montgomery-Fitz"]);
    expect(size).toBeGreaterThanOrEqual(4);
  });

  it("is cut short only when two lines won't do, and then says so", () => {
    const { lines, size } = write(
      "Vice President of Recruitment and Public Relations",
    );
    expect(size).toBe(4);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("Vice President of");
    expect(lines[1]).toMatch(/^Recruitment and.*\u2026$/);
    for (const line of [...lines, ...write("x".repeat(60)).lines])
      expect(wide(line) * size).toBeLessThanOrEqual(40);
    expect(write("Alexandria Montgomery-Fitz", false).lines).toEqual([
      "Alexandria Montgome\u2026",
    ]);
  });
});
