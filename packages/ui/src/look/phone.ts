import {
  CARDS,
  dot,
  paper,
  person,
  type PersonColour,
  ticket,
  type TicketColour,
} from "@repo/theme/paper";
import {
  accent as houseAccent,
  color,
  eventTypeColor,
  font,
  opacity,
  radius,
  elevation,
  entryText,
  lifted,
  size,
  space,
  text,
} from "@repo/theme/phone";
import type { LiftLevel } from "@repo/theme/tokens";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import { type Accent, useAccent } from "../around/around.phone";
import {
  isShare,
  kindOf,
  roleOf,
  rulesOf,
  SHARES,
  TILTS,
  type Colour,
  type Length,
  type Look,
  type Paper,
  type Picks,
  type Radius,
  type Style,
  type Variants,
} from "./look";

const isStep = (key: Length): key is keyof typeof space => key in space;
const step = (key: keyof typeof space) => space[key];
const length = (key: Length) => {
  const role = roleOf(key);
  if (role) return text(role).lineHeight;
  if (isShare(key)) return SHARES[key];
  return isStep(key) ? space[key] : size[key as keyof typeof size];
};
type Cut = keyof typeof ticket;
/** The families a color's name can open with; one with no family is `color`. */
const FAMILY: Record<string, (name: string) => string> = {
  event: (name) => eventTypeColor[name as keyof typeof eventTypeColor],
  paper: (name) => paper[name as keyof typeof paper],
  dot: (name) => dot[name as TicketColour],
  ticket: (name) => ticket[name as Cut].near,
  ticketStub: (name) => ticket[name as Cut].stub,
};
const colour = (key: Colour, accent: Accent) => {
  const [family, name] = key.split(".") as [string, string?];
  if (family === "accent") return accent[name as keyof Accent];
  return name ? FAMILY[family]!(name) : color[key as keyof typeof color];
};
/** A color by a look's name for it, for what takes a color and no look. */
export const colorOf = (key: Colour, accent: Accent = houseAccent) =>
  colour(key, accent);
/** The flat color under the light on it, which is what shows without it. */
const cutFrom = (key: Paper): PartStyle => {
  const plain = CARDS.find((name) => name === key);
  const [family, name] = key.split(".") as [string, string];
  const { near, far } = plain
    ? { near: paper[plain], far: paper[`${plain}End`] }
    : family === "person"
      ? person[name as PersonColour]
      : ticket[name as Cut];
  // A band is lit from the top; a colored card gets darker toward its far side.
  const angle = plain ? 180 : 90;
  return {
    backgroundColor: near,
    experimental_backgroundImage: `linear-gradient(${angle}deg, ${near}, ${far})`,
  };
};
/**
 * A part is a view, words or a drawing's shape, and each takes what the others
 * ignore. `react-native-svg` reads a shape's paints out of its style.
 */
type PartStyle = ViewStyle & TextStyle & { fill?: string; stroke?: string };
/** A line drawn to write on, as thick on web (`web-css.ts`). */
const PEN = 2;
const line = (key: "hair" | "line" | "pen") =>
  key === "pen" ? PEN : key === "line" ? 1 : StyleSheet.hairlineWidth;
const asIs = <T>(value: T) => value;
const corner = (key: Radius) => radius[key];

/** The shadow a part casts: a lifted layer's comes with its lit top edge. */
const castBy = (key: NonNullable<Style["shadow"]>) => {
  const [family, level] = key.split(".") as [string, LiftLevel?];
  return level
    ? { boxShadow: lifted(level).boxShadow }
    : elevation(family as Parameters<typeof elevation>[0]);
};

/** As far from the part, and as thick, as web draws it (`web-css.ts`). */
const ringed = (outlineColor: string): PartStyle => ({
  outlineStyle: "solid",
  outlineWidth: 2,
  outlineOffset: 2,
  outlineColor,
});

/** The keys that become a style of another name, or several. */
type Spread =
  | "text"
  | "typed"
  | "textWeight"
  | "paper"
  | "shadow"
  | "ring"
  | "overlap"
  | "tilt";
/** What each other key becomes, by its own name. */
const RESOLVE: {
  [K in Exclude<keyof Style, Spread>]-?: (
    value: NonNullable<Style[K]>,
    accent: Accent,
  ) => PartStyle[K];
} = {
  position: asIs,
  top: step,
  bottom: step,
  left: step,
  right: step,
  flexDirection: asIs,
  flexWrap: asIs,
  flex: asIs,
  flexGrow: asIs,
  flexShrink: asIs,
  alignItems: asIs,
  alignSelf: asIs,
  justifyContent: asIs,
  gap: step,
  rowGap: step,
  columnGap: step,
  marginTop: step,
  paddingVertical: step,
  paddingTop: step,
  paddingBottom: step,
  paddingLeft: length,
  paddingRight: length,
  width: length,
  maxWidth: length,
  height: length,
  aspectRatio: asIs,
  minHeight: length,
  maxHeight: length,
  minWidth: length,
  backgroundColor: colour,
  fill: colour,
  stroke: colour,
  borderColor: colour,
  borderWidth: line,
  borderStyle: asIs,
  borderTopWidth: line,
  borderLeftWidth: line,
  borderRightWidth: () => StyleSheet.hairlineWidth,
  borderBottomWidth: line,
  borderRadius: corner,
  borderTopLeftRadius: corner,
  borderBottomLeftRadius: corner,
  borderTopRightRadius: corner,
  borderBottomRightRadius: corner,
  opacity: (key) => opacity[key],
  overflow: asIs,
  textAlign: asIs,
  textDecorationLine: asIs,
  color: colour,
};

const resolve = (
  {
    text: role,
    typed,
    textWeight,
    paper: cut,
    shadow,
    ring,
    overlap,
    tilt,
    ...style
  }: Style,
  accent: Accent,
): PartStyle => ({
  ...(role && text(role)),
  ...(typed && entryText(typed)),
  // Android picks a static face by its family, never by a weight.
  ...(textWeight && { fontFamily: font[textWeight] }),
  ...(cut && cutFrom(cut)),
  ...(shadow && castBy(shadow)),
  ...(ring && ringed(colour(ring, accent))),
  ...(overlap && { marginLeft: -space[overlap] }),
  ...(tilt && { transform: [{ rotate: TILTS[tilt] }] }),
  ...Object.fromEntries(
    Object.entries(style).map(([key, value]) => [
      key,
      (
        RESOLVE[key as keyof typeof RESOLVE] as (
          value: unknown,
          accent: Accent,
        ) => unknown
      )(value, accent),
    ]),
  ),
});

/**
 * Whether one of a box's options dims it or clips it. React Native gives a
 * plain view a native view that holds its children only while something like
 * that needs it, so a pick that came and went would move them all to another
 * native parent. That drops a field's keyboard, and on Android it closes the
 * app when the screen leaves just then (#7504). Such a box keeps its view.
 */
const keepsItsView = (it: Look, part: string) =>
  kindOf(it, part) === "box" &&
  rulesOf(it, part).some(
    ({ of, style }) => of && (style.opacity ?? style.overflow) !== undefined,
  );

/**
 * A look on the phone: the props a part's view takes, which are its styles and
 * the name a test finds it by (`chat-card.stripe`). Call it once, beside the
 * component. The same picks always give the same props object, so a memoised
 * row never sees a new style.
 */
export function phoneLook<
  N extends string,
  V extends Variants,
  P extends string,
>(it: Look<N, V, P>, accent: Accent = houseAccent) {
  const parts = new Map(
    Object.keys(it.parts).map((part) => {
      const rules = rulesOf(it, part);
      const sheet = StyleSheet.create(
        Object.fromEntries(
          rules.map(({ style }, at) => [at, resolve(style, accent)]),
        ),
      );
      return [part, rules.map(({ of }, at) => ({ of, style: sheet[at]! }))];
    }),
  );
  const drawn = new Map<
    string,
    { testID: string; style: PartStyle[]; collapsable?: false }
  >();
  const variants = Object.keys(it.variants);
  return (part: P, picks: Picks<V> = {}) => {
    const key = [part, ...variants.map((name) => picks[name] ?? "")].join("|");
    let props = drawn.get(key);
    if (!props) {
      props = {
        testID: `${it.name}.${part}`,
        style: parts
          .get(part)!
          .filter(({ of }) => !of || picks[of.variant] === of.option)
          .map(({ style }) => style),
        ...(keepsItsView(it, part) && { collapsable: false }),
      };
      drawn.set(key, props);
    }
    return props;
  };
}

/**
 * A part's colors by themselves, for what takes a color and no style: a
 * symbol's `tint`, the phone's own switch.
 */
export const colorsOf = ({ style }: { style: PartStyle[] }) =>
  StyleSheet.flatten(style) as { color: string; backgroundColor: string };

/**
 * A look with the chapter's color in it, as a hook: `useLook()` gives what
 * `phoneLook` does, in the color of the chapter that is open. Each color is
 * worked out once.
 */
export function chapterLook<
  N extends string,
  V extends Variants,
  P extends string,
>(it: Look<N, V, P>) {
  const drawn = new WeakMap<Accent, ReturnType<typeof phoneLook<N, V, P>>>();
  return function useLook() {
    const accent = useAccent();
    let ui = drawn.get(accent);
    if (!ui) drawn.set(accent, (ui = phoneLook(it, accent)));
    return ui;
  };
}
