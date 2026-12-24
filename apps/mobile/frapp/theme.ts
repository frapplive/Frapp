import {
  Platform,
  useWindowDimensions,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { Figtree_300Light } from "@expo-google-fonts/figtree/300Light";
import { Figtree_400Regular } from "@expo-google-fonts/figtree/400Regular";
import { Figtree_400Regular_Italic } from "@expo-google-fonts/figtree/400Regular_Italic";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_600SemiBold } from "@expo-google-fonts/figtree/600SemiBold";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";
import { Figtree_700Bold_Italic } from "@expo-google-fonts/figtree/700Bold_Italic";
import {
  fontFaceLine,
  lift,
  liftShine,
  monoFontFace,
  radius as tokenRadius,
  shadow,
  shapeOverrides,
  size as tokenSize,
  type as typeRoles,
  type FontWeightToken,
  type LiftLevel,
  type ShadowToken,
  type TypeRoleName,
} from "@repo/theme/tokens";
import { composerAnatomy } from "@repo/theme/tokens";
import { SHAPE_IN_FORCE } from "./shape";

/**
 * The new Frapp's tokens on the phone (UI cutover, #6440; `spec/ui/cutover.md`).
 *
 * The tokens live once, in `@repo/theme/tokens`, the same source web's
 * stylesheet is generated from, so a colour, a size or a type role is the
 * same value by the same name on both apps (#6444). This module re-exports
 * them and adds only what React Native needs and CSS does not: one font
 * family per weight, tracking in points, and a shadow as a style.
 *
 * No value is written here. A value a board needs and no token names is
 * added to `packages/theme/src/tokens.ts`; lint rejects a raw colour or a
 * bare size anywhere in the new tree, this file included.
 */
export {
  accent,
  color,
  composerAnatomy,
  curve,
  emoji,
  emptyPiece,
  eventTypeColor,
  faceTint,
  glass,
  layer,
  lift,
  motion,
  opacity,
  float,
  replyAnatomy,
  replyElbow,
  startShade,
  scrollbar,
  space,
  timing,
  typingDots,
  wash,
} from "@repo/theme/tokens";

/**
 * The sizes, with the member's density written over them (#7947; #6720).
 * Read once, here, before any component builds its styles; the tokens as
 * they are (Soft) unless the member picked another set (`./shape`). Corners
 * are everyone's: a set changes none.
 */
const shape = shapeOverrides(SHAPE_IN_FORCE);

export const radius: { readonly [K in keyof typeof tokenRadius]: number } =
  tokenRadius;

export const size: { readonly [K in keyof typeof tokenSize]: number } = {
  ...tokenSize,
  ...shape.size,
};

/**
 * The corner of a button `side` across that sits flush in a rounded box
 * (Send, the composer's plus): concentric with the box (`radius.send`,
 * #7599), and never more than half its side, so on Soft it is a circle
 * however each platform treats a corner larger than that.
 */
export function sendCorner(side: number): number {
  return Math.min(radius[composerAnatomy.sendCorner], side / 2);
}

/**
 * The Figtree faces the new tree draws with, keyed by the family name a style
 * names. Android can't pick a static font's weight from `fontWeight`, so
 * every text style carries the family for its weight: set type with
 * {@link text}, never `fontWeight`.
 *
 * The root layout registers them before anything mounts. The light face is
 * what a display title is set in; it ships like any other JavaScript asset,
 * over the air (#6444).
 */
export const fontFaces = {
  Figtree_300Light,
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_400Regular_Italic,
  Figtree_700Bold_Italic,
};

export const font: Record<FontWeightToken, keyof typeof fontFaces> = {
  light: "Figtree_300Light",
  regular: "Figtree_400Regular",
  medium: "Figtree_500Medium",
  semibold: "Figtree_600SemiBold",
  bold: "Figtree_700Bold",
};

/**
 * The italic faces, for emphasis typed into a message: a static face has no
 * slant to switch on, so italic is a family of its own, as a weight is.
 * Two weights, the ones a message's words are set in.
 */
export const italicFont: Record<"regular" | "bold", keyof typeof fontFaces> = {
  regular: "Figtree_400Regular_Italic",
  bold: "Figtree_700Bold_Italic",
};

/** Code in a message: the platform's own monospace (`monoFontFace`). */
export const monoFont: string =
  Platform.OS === "ios" ? monoFontFace.ios : monoFontFace.other;

/**
 * A type role as a text style: `text("body")`, or `text("body", "bold")`
 * where the same line has two states (an unread row). The role's own weight
 * is the default.
 */
export function text(
  role: TypeRoleName,
  weight?: FontWeightToken,
): Pick<TextStyle, "fontFamily" | "fontSize" | "lineHeight" | "letterSpacing"> {
  const { size: fontSize, lineHeight, tracking, weight: own } = typeRoles[role];
  return {
    fontFamily: font[weight ?? own],
    fontSize,
    lineHeight,
    // Tracking is in em in the tokens; React Native takes points.
    letterSpacing: fontSize * tracking,
  };
}

/**
 * How far under the middle of its line an iPhone sets typed words, in
 * points. React Native lifts a `Text`'s words to the middle of a line taller
 * than the face's own; a text field gets the tall line and no lift, so its
 * words sit at the line's foot, 2 points low at `body` (Paul, 2026-12-19:
 * "Text is NOT ALIGNED in any of the text boxes across the entire app").
 * Android centres both, so there it is 0. The line and the face both grow
 * with the phone's text size (`scale`), so the drop does too.
 */
function entryDrop(role: TypeRoleName, scale: number): number {
  if (Platform.OS !== "ios") return 0;
  const { size: fontSize, lineHeight } = typeRoles[role];
  return Math.max(0, ((lineHeight - fontSize * fontFaceLine) / 2) * scale);
}

/**
 * A type role for a field of one line: every `TextInput` that is not
 * `multiline` takes its type from here, never from `text`. On an iPhone the
 * field takes no line height, so it centres its words in its own height as
 * a `Text` beside it is centred, and stands one line tall at least. Android
 * keeps the line height, which it centres itself.
 */
export function entryText(
  role: TypeRoleName,
  weight?: FontWeightToken,
): Pick<
  TextStyle,
  "fontFamily" | "fontSize" | "lineHeight" | "letterSpacing" | "minHeight"
> {
  const { lineHeight, ...face } = text(role, weight);
  return Platform.OS === "ios"
    ? { ...face, minHeight: lineHeight }
    : { ...face, lineHeight };
}

/**
 * The room above and below the words of a `multiline` field, which keeps
 * its role's line height (`text`) so its lines stay a line apart. `pad` is
 * the room the field wants on each side; on an iPhone what `entryDrop`
 * measures moves from above the words to below them, so they sit where a
 * `Text` with that room would. A field with less room than that is moved up
 * whole instead, which is only right for one that draws no edge or fill of
 * its own. `scale` is the phone's text size; a field reads it through
 * `useEntryPad`.
 */
export function entryPad(
  role: TypeRoleName,
  pad = 0,
  scale = 1,
): Pick<ViewStyle, "paddingTop" | "paddingBottom" | "top"> {
  const drop = entryDrop(role, scale);
  return pad >= drop
    ? { paddingTop: pad - drop, paddingBottom: pad + drop }
    : { paddingTop: pad, paddingBottom: pad, top: -drop };
}

/**
 * `entryPad` at the phone's text size: every `multiline` `TextInput` takes
 * this as a style, after its own.
 */
export function useEntryPad(role: TypeRoleName, pad = 0) {
  return entryPad(role, pad, useWindowDimensions().fontScale);
}

/**
 * How tall a `multiline` field with one line in it stands, at the phone's
 * text size: its line and the `pad` on each side.
 */
export function useOneEntryLine(role: TypeRoleName, pad = 0) {
  return typeRoles[role].lineHeight * useWindowDimensions().fontScale + 2 * pad;
}

/** A layer's shadow as a style. Panes cast none; only a floating layer does. */
export function elevation(name: ShadowToken): Pick<ViewStyle, "boxShadow"> {
  const { y, blur, color: shadowColor } = shadow[name];
  return { boxShadow: `0px ${y}px ${blur}px ${shadowColor}` };
}

/**
 * How a floating layer stands off what is under it: its fill, its edge's
 * colour, and its shadow with the light along its top edge (`liftShine`).
 * `cast` swaps the level's shadow for another (a sheet's falls upward).
 * Only the overlay kit (`ui/sheet`, `ui/menu`, `ui/beside`, `ui/dialog`,
 * `ui/toast`) reads this; the layer sets its own edge widths and radius.
 */
export function lifted(
  level: LiftLevel,
  cast: ShadowToken = lift[level].shadow,
): Pick<ViewStyle, "backgroundColor" | "borderColor" | "boxShadow"> {
  return {
    backgroundColor: lift[level].fill,
    borderColor: lift[level].edge,
    boxShadow: `inset 0px 1px 0px ${liftShine}, ${elevation(cast).boxShadow}`,
  };
}
