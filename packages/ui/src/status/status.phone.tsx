import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { statusLook } from "./status.look";
import { STATUS_BOX, STATUSES, type StatusGlyphProps } from "./status.model";

const ui = phoneLook(statusLook);

/** How something stands. Its word is beside it, or in what it opens. */
export function StatusGlyph({ status, size }: StatusGlyphProps) {
  const { tone, d } = STATUSES[status];
  return (
    <Svg viewBox={STATUS_BOX} {...ui("frame", { size })}>
      <Path
        d={d}
        fill="none"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...ui("line", { tone })}
      />
    </Svg>
  );
}
