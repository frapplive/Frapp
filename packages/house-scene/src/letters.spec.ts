import { describe, expect, it } from "vitest";
import { characters, spell, wordsOf } from "./letters";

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
