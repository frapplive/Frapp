import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it } from "vitest";
import { composerAnatomy } from "@repo/theme/tokens";
import { SYMBOLS, type SymbolName } from "@repo/theme/symbols";
import { color } from "@repo/theme/phone";
import { Symbol } from "@/frapp/ui/symbol";

/** Lucide's component name for a kebab-case icon: `undo-2` is `Undo2`. */
const pascal = (kebab: string) =>
  kebab.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());

function drawn(name: SymbolName) {
  let tree: ReactTestRenderer;
  act(() => {
    tree = create(<Symbol name={name} tint={color.ok} />);
  });
  const icon = tree!.root.findByType(Symbol).children[0];
  if (typeof icon === "string") throw new Error(`${name} drew text`);
  return icon;
}

describe("the phone's symbols", () => {
  // The register is the one list; web's `S` and this map both draw it, so
  // the same action can't draw a palette on web and a pencil here (#7952).
  it("draws every meaning with the Lucide icon the register names", () => {
    for (const name of Object.keys(SYMBOLS) as SymbolName[]) {
      const icon = drawn(name);
      expect((icon.type as { displayName?: string }).displayName, name).toBe(
        pascal(SYMBOLS[name]),
      );
      expect(icon.props.color, name).toBe(color.ok);
    }
  });

  it("fills only the meanings the register fills", () => {
    expect(drawn("starred").props.fill).toBe(color.ok);
    expect(drawn("star").props.fill).toBe("none");
  });

  it("has a meaning for every composer glyph", () => {
    for (const glyph of Object.values(composerAnatomy.glyph)) {
      expect(Object.keys(SYMBOLS)).toContain(glyph);
    }
  });
});
