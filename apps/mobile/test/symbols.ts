import type { ReactTestInstance } from "react-test-renderer";
import { color } from "@repo/theme/phone";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { flatStyle } from "./flat-style";

/**
 * A symbol as a screen draws it: its meaning (the name from the shared
 * register, `@repo/theme/symbols`), the colour it's tinted and its size in
 * points. Specs check meanings, not glyphs, so a glyph picked again in the
 * register moves every screen at once and breaks no spec (#7952).
 */
export type DrawnSymbol = { name: SymbolName; color: string; size: number };

function read(node: ReactTestInstance): DrawnSymbol {
  const svg = node.findByType("Svg" as never);
  return {
    name: node.props.name as SymbolName,
    color: (node.props.tint as string | undefined) ?? color.text,
    size: Number(flatStyle(svg.props.style).width),
  };
}

/** Every symbol drawn under `root`, in drawing order. */
export function drawnSymbols(root: ReactTestInstance): DrawnSymbol[] {
  return root.findAllByType(Symbol).map(read);
}

/** The one symbol drawn under `root`; throws when there are none or several. */
export function drawnSymbol(root: ReactTestInstance): DrawnSymbol {
  return read(root.findByType(Symbol));
}
