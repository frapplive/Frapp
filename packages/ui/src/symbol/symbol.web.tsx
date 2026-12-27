import { webLook } from "../look/web";
import type { SymbolLook } from "./symbol.look";
import {
  SYMBOL_BOX,
  type SymbolName,
  symbolOf,
  type SymbolProps,
  type SymbolSize,
} from "./symbol.model";

export type { SymbolName };

const uiClass = webLook<SymbolLook>("symbol");
/** Across where nothing says a size: no control around it, no `size`. */
const UNSIZED = 24;

/**
 * One symbol, in the color of the words it stands with. The control or the
 * row it sits in carries the words, unless it has a `label`. A control sizes the symbol
 * in it, so `size` is for one that stands anywhere else.
 */
export function Symbol({
  size,
  label,
  className,
  ...what
}: SymbolProps & {
  size?: SymbolSize;
  /** What it says, where no words beside it do. */
  label?: string;
  /** Where it sits, and an ink of its own. */
  className?: string;
}) {
  const { d, strokeWidth, filled } = symbolOf(what);
  return (
    <svg
      {...(label
        ? { role: "img", "aria-label": label }
        : { "aria-hidden": true })}
      data-symbol={what.name}
      viewBox={SYMBOL_BOX}
      width={UNSIZED}
      height={UNSIZED}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={uiClass("frame", { size }, className)}
    >
      <path d={d} />
    </svg>
  );
}
