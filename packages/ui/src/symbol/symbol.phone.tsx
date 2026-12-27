import { color } from "@repo/theme/phone";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { symbolLook } from "./symbol.look";
import {
  SYMBOL_BOX,
  type SymbolName,
  symbolOf,
  type SymbolProps,
  type SymbolSize,
} from "./symbol.model";

export type { SymbolName };

const ui = phoneLook(symbolLook);

/**
 * One symbol. Decorative: the control or the row it sits in carries the
 * words, so a screen reader skips it.
 */
export function Symbol({
  size = "regular",
  tint = color.text,
  ...what
}: SymbolProps & {
  size?: SymbolSize;
  /** A color token; the color of words when not given. */
  tint?: string;
}) {
  const { d, strokeWidth, filled } = symbolOf(what);
  return (
    <Svg
      viewBox={SYMBOL_BOX}
      accessibilityElementsHidden
      importantForAccessibility="no"
      {...ui("frame", { size })}
    >
      <Path
        d={d}
        fill={filled ? tint : "none"}
        stroke={tint}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
