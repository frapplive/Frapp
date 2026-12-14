import { describe, expect, it } from "vitest";
import { composerAnatomy } from "@repo/theme/tokens";
import { SYMBOLS, type SymbolName } from "@repo/theme/symbols";
import { COMPOSER_GLYPH } from "./composer-glyphs";
import { S } from "./symbol";

/** Lucide's component name for a kebab-case icon: `undo-2` is `Undo2`. */
const pascal = (kebab: string) =>
  kebab.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());

describe("web's symbols", () => {
  // The register is the one list; the phone's `Symbol` and this map both
  // draw it, so the same action can't draw a palette here and a pencil on
  // the phone (#7952).
  it("draws every meaning with the Lucide icon the register names", () => {
    const names = Object.keys(SYMBOLS) as SymbolName[];
    expect(Object.keys(S).sort()).toEqual([...names].sort());
    for (const name of names) {
      expect(S[name].displayName, name).toBe(pascal(SYMBOLS[name]));
    }
  });

  it("draws the composer's glyphs as the same meanings", () => {
    for (const [, glyph] of Object.entries(composerAnatomy.glyph)) {
      expect(COMPOSER_GLYPH[glyph], glyph).toBe(S[glyph]);
    }
  });
});
