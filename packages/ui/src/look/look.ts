import type {
  CARDS,
  paper,
  PersonColour,
  ticket,
  TicketColour,
} from "@repo/theme/paper";
import type {
  AccentRole,
  color,
  eventTypeColor,
  FontWeightToken,
  LiftLevel,
  opacity,
  radius,
  shadow,
  size,
  space,
  TypeRoleName,
} from "@repo/theme/tokens";

/**
 * A look: how one component is drawn, written once for web and the phone.
 *
 * Keys are React Native's own style names, from the closed list below. Values
 * are token NAMES, never values, so each side still resolves a token where it
 * draws (the density set and the browser's text size, on web). `web-css.ts`
 * turns a look into CSS and `phone.ts` into a `StyleSheet`; a key or a token
 * the list doesn't have is a type error on both.
 *
 * It never holds both a side and the shorthand over it (`paddingLeft` and
 * `paddingHorizontal`): React Native lets the side win whichever comes later,
 * and CSS the later one, so the two apps would draw one look differently.
 *
 * The list grows by one key at a time, in the change whose component needs it.
 * It is for what a component looks like: how a screen lays its parts out stays
 * in the screen, as `fr:` classes on web and a `StyleSheet` on the phone.
 */

export type Colour =
  | keyof typeof color
  /** The chapter's own. On the phone its drawing reads the look with `chapterLook`. */
  | `accent.${AccentRole}`
  | `event.${keyof typeof eventTypeColor}`
  | `paper.${keyof typeof paper}`
  | `dot.${TicketColour}`
  | `ticket.${keyof typeof ticket}`
  | `ticketStub.${keyof typeof ticket}`;
/** What a part is cut from: a color that falls away from its lit side. */
export type Paper =
  | (typeof CARDS)[number]
  | `ticket.${keyof typeof ticket}`
  | `person.${PersonColour}`;
export type Space = keyof typeof space;
/** How much of the width there is a part takes. */
export const SHARES = {
  quarter: "25%",
  third: "33.3333%",
  twoFifths: "40%",
  half: "50%",
  threeFifths: "60%",
  full: "100%",
} as const;
/**
 * A size by name, a step of the spacing scale, a share of the width there is,
 * or the height of a line of words in a type role.
 */
export type Length =
  keyof typeof size | Space | keyof typeof SHARES | `line.${TypeRoleName}`;
export const isShare = (key: Length): key is keyof typeof SHARES =>
  key in SHARES;
/** The role whose line a length is as tall as, if it is one. */
export const roleOf = (key: Length) =>
  String(key).startsWith("line.")
    ? (String(key).slice("line.".length) as TypeRoleName)
    : null;
export type Radius = keyof typeof radius;
/**
 * How far a part hangs off true: a notice pinned by one nail. The same turn
 * on web and the phone.
 */
export const TILTS = { left: "-1.5deg", right: "1.2deg", slight: "-0.6deg" } as const;
export type Tilt = keyof typeof TILTS;

export type Style = {
  position?: "absolute";
  top?: Space;
  bottom?: Space;
  left?: Space;
  right?: Space;
  flexDirection?: "row" | "column";
  flexWrap?: "wrap";
  /** Takes what room is left. */
  flex?: 1;
  flexGrow?: 1;
  /** Gives way, so words in a row wrap rather than run past it. */
  flexShrink?: 1;
  alignItems?: "center" | "flex-start" | "flex-end";
  alignSelf?: "flex-start" | "center" | "flex-end" | "stretch";
  justifyContent?: "center" | "flex-start" | "flex-end";
  gap?: Space;
  /** The two gaps of a row that wraps, where they differ. */
  rowGap?: Space;
  columnGap?: Space;
  marginTop?: Space;
  /** How far it lies over the one before it in a row. */
  overlap?: Space;
  paddingVertical?: Space;
  paddingTop?: Space;
  paddingBottom?: Space;
  /** A size by name keeps words clear of what is drawn beside them. */
  paddingLeft?: Length;
  paddingRight?: Length;
  width?: Length;
  maxWidth?: Length;
  height?: Length;
  /** As tall as it is wide. */
  aspectRatio?: 1;
  minHeight?: Length;
  maxHeight?: Length;
  minWidth?: Length;
  backgroundColor?: Colour;
  paper?: Paper;
  /** A shape of a drawing, or its line. */
  fill?: Colour;
  stroke?: Colour;
  borderColor?: Colour;
  /**
   * "hair": the thinnest line a screen draws. "line": the edge that is all
   * there is of a thing. "pen": one drawn to write on.
   */
  borderWidth?: "hair" | "line" | "pen";
  /** Nothing picked yet, or a guess. */
  borderStyle?: "dashed";
  /** One side's line alone: a rule under a row, or between two tabs. */
  borderTopWidth?: "hair" | "line" | "pen";
  borderLeftWidth?: "hair" | "line" | "pen";
  borderRightWidth?: "hair";
  borderBottomWidth?: "hair" | "line" | "pen";
  borderRadius?: Radius;
  /** The corners of one side, for a part that meets another. */
  borderTopLeftRadius?: Radius;
  borderBottomLeftRadius?: Radius;
  borderTopRightRadius?: Radius;
  borderBottomRightRadius?: Radius;
  /** Its own by name, or what a lifted layer casts, with its lit top edge. */
  shadow?: keyof typeof shadow | `lift.${LiftLevel}`;
  /** A line round a part and clear of it: the one of a few this is about. */
  ring?: Colour;
  opacity?: keyof typeof opacity;
  overflow?: "hidden";
  /** Hangs a little off true, as a pinned notice does. */
  tilt?: Tilt;
  /** A part of words: the type role they are set in, whole. */
  text?: TypeRoleName;
  /**
   * The same for one line someone types in, which an iPhone sets lower than
   * words unless its line height is left out.
   */
  typed?: TypeRoleName;
  /** A weight over the role's own, where one line has two states. */
  textWeight?: FontWeightToken;
  textAlign?: "center" | "right";
  textDecorationLine?: "line-through" | "underline";
  /** Words take no colour from what holds them, so a part of words names one. */
  color?: Colour;
};

/** What can differ from one of these to the next, each with its options. */
export type Variants = Record<string, readonly string[]>;
export type Picks<V extends Variants> = {
  readonly [K in keyof V]?: V[K][number];
};

export type Part<V extends Variants> = {
  /** A run inside a line of words: it takes that line's size and flow. */
  run?: true;
  base: Style;
  when?: { readonly [K in keyof V]?: { readonly [O in V[K][number]]?: Style } };
};

export type Look<
  N extends string = string,
  V extends Variants = Variants,
  P extends string = string,
> = {
  name: N;
  variants: V;
  parts: Record<P, Part<V>>;
};

/**
 * The variants that hold only while a control is being used, by the
 * name every look gives them. A web drawing passes the pick at rest and its
 * rule waits for the browser's own state (`web-css.ts`); the phone passes it
 * while the finger is down (`press`), someone is typing in it (`focus`) or the
 * menu is open (`open`). It has no pointer to hover, and no arrow keys to
 * point at one row of a list (`lit`).
 */
export const LIVE = ["hover", "lit", "press", "focus", "open"] as const;
export type Live = (typeof LIVE)[number];
export const isLive = (variant: string): variant is Live =>
  (LIVE as readonly string[]).includes(variant);

/** Types the object and nothing else: a look runs no code. */
export function look<
  const N extends string,
  const V extends Variants,
  P extends string,
>(it: Look<N, V, P>): Look<N, V, P> {
  return it;
}

/**
 * What a part is, by any of its rules: a box, which lays out its children as a
 * view does, words, or what lays out nothing: a run in a line of words, a
 * shape inside a drawing.
 */
export const kindOf = (
  it: Look,
  part: string,
): "box" | "words" | "run" | "shape" => {
  if (it.parts[part]!.run) return "run";
  const says = (key: "text" | "typed" | "fill" | "stroke") =>
    rulesOf(it, part).some(({ style }) => style[key] !== undefined);
  if (says("text") || says("typed")) return "words";
  return says("fill") || says("stroke") ? "shape" : "box";
};

/** One style, and the option it is for; no option is the part's own. */
export type Rule = {
  of: { variant: string; option: string } | null;
  style: Style;
};

/**
 * A part as an ordered list of rules, weakest first: its own style, then each
 * option's in the order `variants` lists the variants. Both sides read this
 * one list, so which style wins is decided here and nowhere else.
 */
export function rulesOf(it: Look, part: string): Rule[] {
  const { base, when = {} } = it.parts[part]!;
  return [
    { of: null, style: base },
    ...Object.keys(it.variants).flatMap((variant) =>
      Object.entries(when[variant] ?? {}).map(([option, style]) => ({
        of: { variant, option },
        style: style!,
      })),
    ),
  ];
}
