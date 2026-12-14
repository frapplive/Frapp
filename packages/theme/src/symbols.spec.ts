import { describe, expect, it } from "vitest";
import {
  FILLED_SYMBOLS,
  SYMBOL_SYNONYMS,
  SYMBOLS,
  type SymbolName,
} from "./symbols";

const names = Object.keys(SYMBOLS) as SymbolName[];

describe("the symbol register", () => {
  it("names each icon in Lucide's own kebab-case", () => {
    for (const name of names) {
      expect(SYMBOLS[name], name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it("lets two meanings share an icon only as a listed synonym (#7952)", () => {
    const byIcon = new Map<string, SymbolName[]>();
    for (const name of names) {
      byIcon.set(SYMBOLS[name], [...(byIcon.get(SYMBOLS[name]) ?? []), name]);
    }
    const allowed = (pair: readonly SymbolName[]) =>
      SYMBOL_SYNONYMS.some((group) => pair.every((n) => group.includes(n)));
    const shared = [...byIcon.entries()].filter(
      ([, meanings]) => meanings.length > 1 && !allowed(meanings),
    );
    // A pair listed here is one icon meaning two things: give one of them
    // its own icon, or, if they are one idea, list them in SYMBOL_SYNONYMS.
    expect(shared).toEqual([]);
  });

  it("keeps each synonym group on one icon, and names only real meanings", () => {
    for (const group of SYMBOL_SYNONYMS) {
      for (const name of group) expect(names, name).toContain(name);
      expect(
        new Set(group.map((name) => SYMBOLS[name])).size,
        group.join(),
      ).toBe(1);
    }
  });

  it("fills only meanings it has", () => {
    for (const name of FILLED_SYMBOLS) expect(names).toContain(name);
  });
});
