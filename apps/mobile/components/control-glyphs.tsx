import { Path } from "react-native-svg";
import { Frame, paint } from "@/components/glyph-recipe";

/**
 * The back arrow the old look's `BackRow` draws. It takes only the stroke
 * recipe's detail stroke, with no silhouette fill, from `glyph-recipe.tsx`'s
 * `Frame` and `paint`, so a change to the recipe reaches it too. Decorative:
 * the control that holds it carries the label.
 */

interface ControlGlyphProps {
  color: string;
  size?: number;
}

const DEFAULT_SIZE = 20;

/**
 * The back arrow's stroke: heavier than the recipe's 1.6, the weight the
 * back-row capsule drew its own arrow at before it drew this one. Every back
 * arrow on mobile takes it.
 */
const BACK_STROKE_WIDTH = 2.2;

/**
 * Back: a left chevron. The chat thread header draws it at 20, and every
 * `BackRow` capsule (`‹ You`, `‹ Calendar`, `‹ Chat`) at 18, so the two
 * kinds of back control show one arrow. Drawn, never typed: a `‹` character
 * sits on the text's x-height, so in a centered row its ink lands below the
 * title's middle (foundations.md §7, Aligning a row).
 */
export function BackGlyph({ color, size = DEFAULT_SIZE }: ControlGlyphProps) {
  const { detail } = paint({ color });
  return (
    <Frame size={size}>
      <Path d="M14.5 6l-6 6 6 6" {...detail} strokeWidth={BACK_STROKE_WIDTH} />
    </Frame>
  );
}
