import { webLook } from "../look/web";
import type { GlyphLook } from "./glyph.look";
import {
  GLYPH_BOX,
  glyphPicks,
  GLYPHS,
  penWidth,
  type GlyphProps,
} from "./glyph.model";

const uiClass = webLook<GlyphLook>("glyph");

/** A small drawn mark. What it means is said beside it, or by its press. */
export function Glyph(props: GlyphProps) {
  const { frame, pen } = glyphPicks(props);
  return (
    <svg
      aria-hidden="true"
      viewBox={GLYPH_BOX}
      fill="none"
      className={uiClass("frame", frame)}
    >
      <path
        d={GLYPHS[props.name]}
        strokeWidth={penWidth(props)}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={uiClass("pen", pen)}
      />
    </svg>
  );
}
