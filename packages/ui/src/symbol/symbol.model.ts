import { SYMBOL_PATHS } from "@repo/theme/symbol-paths";
import {
  FILLED_SYMBOLS,
  type SymbolName as LucideName,
  SYMBOLS,
} from "@repo/theme/symbols";

/** The letters in a frame, since no picture says "GIF" and Lucide has none. */
const GIF = {
  path: "M3.5 6h17v12h-17zM9.5 10.3H7.3v3.4h2.2v-1.4M12.3 10.3v3.4M17 10.3h-2.2v3.4M14.8 12.2h1.7",
  // The letters are spaced for it: a heavier line closes the F's bars.
  line: 1.7,
};

/** What a symbol means, never what it looks like: `edit`, not a pencil. */
export type SymbolName = LucideName | "gif";
export type SymbolSize =
  "badge" | "small" | "regular" | "large" | "back" | "answer";

export const SYMBOL_BOX = "0 0 24 24";
const LINE = 2;

export type SymbolProps = {
  name: SymbolName;
  /** Filled in its ink: an answer given. A kept favorite always is. */
  filled?: boolean;
};

/** Every symbol is one line, so a clear ink is no darker where it crosses. */
export const symbolOf = ({ name, filled = false }: SymbolProps) =>
  name === "gif"
    ? { d: GIF.path, strokeWidth: GIF.line, filled }
    : {
        d: SYMBOL_PATHS[SYMBOLS[name]],
        strokeWidth: LINE,
        filled: filled || FILLED_SYMBOLS.includes(name),
      };
