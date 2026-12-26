import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { glyphLook } from "./glyph.look";
import {
  GLYPH_BOX,
  glyphPicks,
  GLYPHS,
  penWidth,
  type GlyphProps,
} from "./glyph.model";

const ui = phoneLook(glyphLook);

/** A small drawn mark. What it means is said beside it, or by its press. */
export function Glyph(props: GlyphProps) {
  const { frame, pen } = glyphPicks(props);
  return (
    <Svg viewBox={GLYPH_BOX} {...ui("frame", frame)}>
      <Path
        d={GLYPHS[props.name]}
        fill="none"
        strokeWidth={penWidth(props)}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...ui("pen", pen)}
      />
    </Svg>
  );
}
