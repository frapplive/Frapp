import {
  GLYPH_BACK_OPACITY,
  GLYPH_VIEW_BOX,
  NAV_GLYPHS,
  type NavGlyphName,
} from "@repo/theme/nav-glyphs";
import { Crest } from "./crest";

/** One of the app's duotone nav glyphs, or the crest when `name` is null. */
export function Glyph({
  name,
  size = 20,
}: {
  name: NavGlyphName | null;
  size?: number;
}) {
  // As wide as the glyphs, so the words beside a column of them line up.
  if (!name) return <Crest width={size} height={Math.round(size * 0.9)} />;
  const paths = NAV_GLYPHS[name];
  return (
    <svg
      viewBox={GLYPH_VIEW_BOX}
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
    >
      <path opacity={GLYPH_BACK_OPACITY.rest} d={paths.back} />
      <path d={paths.front} />
    </svg>
  );
}
