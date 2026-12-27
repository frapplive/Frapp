import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { SYMBOL_BOX } from "../symbol/symbol.model";
import { statusLook } from "./status.look";
import { type StatusGlyphProps, statusOf } from "./status.model";

const ui = phoneLook(statusLook);

/** How something stands. Its word is beside it, or in what it opens. */
export function StatusGlyph({ status, size }: StatusGlyphProps) {
  const { tone, line } = statusOf(status);
  return (
    <Svg viewBox={SYMBOL_BOX} {...ui("frame", { size })}>
      <Path
        d={line.d}
        fill="none"
        strokeWidth={line.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...ui("line", { tone })}
      />
    </Svg>
  );
}
