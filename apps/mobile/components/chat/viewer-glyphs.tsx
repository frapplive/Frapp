import { Path } from "react-native-svg";
import { Frame, paint } from "@/components/glyph-recipe";

/**
 * The image viewer's own controls (`image-viewer.tsx`): the two step
 * chevrons (`spec/ui/design-system/iconography.md` §6.1.4). Its close and
 * share are the app-wide `CloseGlyph` and `ShareGlyph` in
 * `components/control-glyphs.tsx`, drawn at {@link VIEWER_GLYPH_SIZE}. They
 * are control furniture, a verb on a button, so they draw only the stroke
 * recipe's detail strokes, with no silhouette fill. Drawn from
 * `glyph-recipe.tsx`'s `Frame` and `paint`, so a change to the recipe reaches
 * them too.
 */

/**
 * A full-screen photo viewer's backdrop and ink, shared by chat's
 * (`image-viewer.tsx`) and the photo pager albums and tasks open in
 * (`components/photo-pager.tsx`).
 * The backdrop is black in both themes, so its controls are white rather than
 * a theme text role (and never the chapter accent): at 80%, so nothing in the
 * corner draws the eye before the image does.
 */
export const VIEWER_BACKDROP = "rgba(0,0,0,0.92)";
export const VIEWER_CONTROL_COLOR = "rgba(255,255,255,0.8)";
export const VIEWER_COUNTER_COLOR = "rgba(255,255,255,0.6)";

/** Every viewer control draws at this size, the close × included. */
export const VIEWER_GLYPH_SIZE = 24;
const SIZE = VIEWER_GLYPH_SIZE;

interface ViewerGlyphProps {
  color: string;
}

export function ChevronGlyph({
  color,
  direction,
}: ViewerGlyphProps & { direction: "left" | "right" }) {
  const { detail } = paint({ color });
  return (
    <Frame size={SIZE}>
      <Path
        d={direction === "left" ? "M14.5 6l-6 6 6 6" : "M9.5 6l6 6-6 6"}
        {...detail}
      />
    </Frame>
  );
}
