import type { ReactNode } from "react";
import Svg from "react-native-svg";
import { tint } from "@/lib/theme";

/**
 * The old look's stroke recipe, for the few glyphs the app's root still draws
 * (`control-glyphs.tsx`): a 1.6px stroke on a 24px grid, the silhouette at 16%
 * of the stroke hue (6% white when neutral), and secondary strokes unfilled.
 * One definition, so a glyph can't drift off it while looking like it complies
 * (#3428). The new screens draw `apps/mobile/frapp/ui/symbol.tsx` instead.
 */

export const STROKE_WIDTH = 1.6;

/** The emphasis fill: the stroke hue, faint enough to stay behind the lines. */
const EMPHASIS_FILL_ALPHA = 0.16;

/**
 * The neutral fill, white at 6%. A literal rather than a token read because no
 * token carries it: the nearest, `border.hairline`, is 8% and semantically a
 * border, so borrowing it would drift the glyph the next time hairlines are
 * retuned.
 */
export const NEUTRAL_FILL = "rgba(255,255,255,0.06)";

/** A list row's leading icon, {@link Frame}'s default. */
const DEFAULT_SIZE = 20;

export type GlyphPaintProps = {
  /** The stroke hue: a neutral text step, a place hue, or an accent. */
  color: string;
  /** `true` draws the neutral fill rather than the stroke hue's tint. */
  neutral?: boolean;
};

/**
 * The recipe's strokes and fills: `body` for the primary silhouette, `detail`
 * for a secondary stroke.
 */
export function paint({ color, neutral = false }: GlyphPaintProps) {
  const fill = neutral ? NEUTRAL_FILL : tint(color, EMPHASIS_FILL_ALPHA);
  return {
    body: {
      fill,
      stroke: color,
      strokeWidth: STROKE_WIDTH,
      strokeLinejoin: "round" as const,
    },
    detail: {
      fill: "none",
      stroke: color,
      strokeWidth: STROKE_WIDTH,
      strokeLinecap: "round" as const,
      strokeLinejoin: "round" as const,
    },
  };
}

/**
 * The 24 grid at the size asked for. Hidden from screen readers by default, for
 * a glyph whose label sits beside it; `hidden={false}` leaves that to the caller (a
 * glyph inside a control that names itself), and `accessible={false}` is
 * passed through for one that only opts out of being an element.
 */
export function Frame({
  children,
  size = DEFAULT_SIZE,
  hidden = true,
  accessible,
}: {
  children: ReactNode;
  size?: number;
  hidden?: boolean;
  accessible?: boolean;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      {...(hidden
        ? {
            accessibilityElementsHidden: true,
            importantForAccessibility: "no-hide-descendants" as const,
          }
        : null)}
      {...(accessible === undefined ? null : { accessible })}
    >
      {children}
    </Svg>
  );
}
