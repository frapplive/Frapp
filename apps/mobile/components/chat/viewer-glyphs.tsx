import { Path } from "react-native-svg";
import { Frame, paint } from "@/components/glyph-recipe";

/**
 * The step chevron (`spec/ui/design-system/iconography.md` §6.1.4), drawn
 * first for chat's image viewer and now by the events calendar, the channel
 * actions menu and the status sheet. The photo pager's close and chat's
 * share are the app-wide `CloseGlyph` and `ShareGlyph` in
 * `components/control-glyphs.tsx`, drawn at {@link VIEWER_GLYPH_SIZE}. They
 * are control furniture, a verb on a button, so they draw only the stroke
 * recipe's detail strokes, with no silhouette fill. Drawn from
 * `glyph-recipe.tsx`'s `Frame` and `paint`, so a change to the recipe reaches
 * them too.
 */

/**
 * The ink of the photo pager albums, tasks and chat open in
 * (`components/photo-pager.tsx`). Its ground is black in both themes, so its
 * controls are white rather than a theme text role (and never the chapter
 * accent): at 80%, so nothing in the corner draws the eye before the image
 * does.
 */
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
