import { Path } from "react-native-svg";
import { Frame, paint } from "@/components/glyph-recipe";

/**
 * The verbs an icon-only control draws (`spec/ui/design-system/components.md`
 * § Icon-only actions, `iconography.md` §6.1.5): close or dismiss, edit, mark
 * all read, try again, share, back, and List / Grid's two layouts. Share also leads a labelled button (setup's
 * `Share invite`), and the invite link's own mark, `LinkGlyph`, lives here
 * beside it. Control furniture, so they draw only the §1 stroke recipe's
 * detail strokes, with no silhouette fill, from `glyph-recipe.tsx`'s `Frame`
 * and `paint`, so a change to the recipe reaches them too. Back keeps the
 * recipe but draws a heavier stroke.
 *
 * One file, so every dismiss on mobile is the same ×: the network banner, the
 * thread's error banner, the composer's chips, the image viewer and
 * the service-hours proof row all draw {@link CloseGlyph}.
 *
 * 20px by default, §2's size for an icon button. The image viewer passes 24.
 * Decorative: the control that holds the glyph carries the label.
 */

interface ControlGlyphProps {
  color: string;
  size?: number;
}

const DEFAULT_SIZE = 20;

/** A chevron pointing right, shared by the two glyphs that draw one. */
const RIGHT_CHEVRON = "M9.5 6l6 6-6 6";

/**
 * A disclosure chevron, for something that opens in place: down while what
 * it opens is shown, right while it is hidden, as a "More options" row and a
 * collapsed channel section draw it. A row that goes somewhere else (a
 * screen, a sheet, a picker) ends in {@link ForwardGlyph} instead.
 */
export function DisclosureGlyph({
  color,
  size = DEFAULT_SIZE,
  direction,
}: ControlGlyphProps & { direction: "right" | "down" | "up" }) {
  const { detail } = paint({ color });
  const d =
    direction === "right"
      ? RIGHT_CHEVRON
      : direction === "down"
        ? "M6 9.5l6 6 6-6"
        : "M6 14.5l6-6 6 6";
  return (
    <Frame size={size}>
      <Path d={d} {...detail} />
    </Frame>
  );
}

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
