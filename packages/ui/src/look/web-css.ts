import { chapterColor, tokenName } from "@repo/theme/frapp-css";
import type { accent, TypeRoleName } from "@repo/theme/tokens";
import { partClass, pickClass } from "./class-name";
import {
  isLive,
  isShare,
  kindOf,
  type Live,
  roleOf,
  rulesOf,
  SHARES,
  TILTS,
  type Colour,
  type Length,
  type Look,
  type Style,
} from "./look";

/**
 * A look written out as CSS, over the variables `@repo/theme/frapp.css`
 * declares. It runs when `npm run looks:write -w packages/ui` does, never in a
 * page: `written.spec.ts` holds the committed files to it.
 */

const token = (family: string, key: string | number) =>
  `var(--fr-${family}-${tokenName(key)})`;
const space = (key: string | number) => token("spacing", key);
// A named size and a step of the scale are one family of variables.
const length = (key: Length) => {
  const role = roleOf(key);
  if (role) return `var(--fr-text-${tokenName(role)}--line-height)`;
  return isShare(key) ? SHARES[key] : space(key);
};
const colour = (key: Colour) =>
  key.startsWith("accent.")
    ? chapterColor(key.slice("accent.".length) as keyof typeof accent)
    : token("color", key.replace(".", "-"));

const line = (key: "hair" | "line" | "pen") => (key === "pen" ? "2px" : "1px");

const type = (role: TypeRoleName) =>
  [
    `font-size: ${token("text", role)}`,
    ...["line-height", "letter-spacing", "font-weight"].map(
      (key) => `${key}: var(--fr-text-${tokenName(role)}--${key})`,
    ),
  ].join(";\n    ");

const DECLARE: {
  [K in keyof Style]-?: (value: NonNullable<Style[K]>) => string;
} = {
  position: (value) => `position: ${value}`,
  top: (value) => `top: ${space(value)}`,
  bottom: (value) => `bottom: ${space(value)}`,
  left: (value) => `left: ${space(value)}`,
  right: (value) => `right: ${space(value)}`,
  flexDirection: (value) => `flex-direction: ${value}`,
  flexWrap: (value) => `flex-wrap: ${value}`,
  flex: () => "flex: 1 1 0%",
  flexGrow: () => "flex-grow: 1",
  flexShrink: () => "flex-shrink: 1",
  alignItems: (value) => `align-items: ${value}`,
  alignSelf: (value) => `align-self: ${value}`,
  justifyContent: (value) => `justify-content: ${value}`,
  gap: (value) => `gap: ${space(value)}`,
  rowGap: (value) => `row-gap: ${space(value)}`,
  columnGap: (value) => `column-gap: ${space(value)}`,
  marginTop: (value) => `margin-top: ${space(value)}`,
  overlap: (value) => `margin-left: calc(${space(value)} * -1)`,
  paddingVertical: (value) => `padding-block: ${space(value)}`,
  paddingTop: (value) => `padding-top: ${space(value)}`,
  paddingBottom: (value) => `padding-bottom: ${space(value)}`,
  paddingLeft: (value) => `padding-left: ${length(value)}`,
  paddingRight: (value) => `padding-right: ${length(value)}`,
  width: (value) => `width: ${length(value)}`,
  maxWidth: (value) => `max-width: ${length(value)}`,
  height: (value) => `height: ${length(value)}`,
  aspectRatio: (value) => `aspect-ratio: ${value}`,
  minHeight: (value) => `min-height: ${length(value)}`,
  maxHeight: (value) => `max-height: ${length(value)}`,
  minWidth: (value) => `min-width: ${length(value)}`,
  backgroundColor: (value) => `background-color: ${colour(value)}`,
  paper: (value) =>
    `background-image: ${token("background-image-paper", value.replace(".", "-"))}`,
  fill: (value) => `fill: ${colour(value)}`,
  stroke: (value) => `stroke: ${colour(value)}`,
  borderColor: (value) => `border-color: ${colour(value)}`,
  // The app's own base rule gives every element a solid border of no width.
  borderWidth: (value) => `border-width: ${line(value)}`,
  borderStyle: (value) => `border-style: ${value}`,
  borderTopWidth: (value) => `border-top-width: ${line(value)}`,
  borderLeftWidth: (value) => `border-left-width: ${line(value)}`,
  borderRightWidth: () => "border-right-width: 1px",
  borderBottomWidth: (value) => `border-bottom-width: ${line(value)}`,
  borderRadius: (value) => `border-radius: ${token("radius", value)}`,
  borderTopLeftRadius: (value) =>
    `border-top-left-radius: ${token("radius", value)}`,
  borderBottomLeftRadius: (value) =>
    `border-bottom-left-radius: ${token("radius", value)}`,
  borderTopRightRadius: (value) =>
    `border-top-right-radius: ${token("radius", value)}`,
  borderBottomRightRadius: (value) =>
    `border-bottom-right-radius: ${token("radius", value)}`,
  shadow: (value) => `box-shadow: ${token("shadow", value.replace(".", "-"))}`,
  // A shadow, so the keyboard's own ring, an outline, is still seen over it.
  ring: (value) =>
    `box-shadow: 0 0 0 2px ${token("color", "pane")}, 0 0 0 4px ${colour(value)}`,
  opacity: (value) => `opacity: ${token("opacity", value)}`,
  overflow: (value) => `overflow: ${value}`,
  tilt: (value) => `rotate: ${TILTS[value]}`,
  text: type,
  typed: type,
  textWeight: (value) => `font-weight: ${token("font-weight", value)}`,
  textAlign: (value) => `text-align: ${value}`,
  textDecorationLine: (value) => `text-decoration-line: ${value}`,
  color: (value) => `color: ${colour(value)}`,
};

/** A role says its own weight, so it is written first, whichever the look
 * names first: the phone reads the two the same way. */
const declarations = ({ text, typed, ...style }: Style) =>
  Object.entries({
    ...(text && { text }),
    ...(typed && { typed }),
    ...style,
  }).map(([key, value]) =>
    (DECLARE[key as keyof Style] as (value: unknown) => string)(value),
  );

/**
 * What React Native gives a view without being asked and a browser doesn't, so
 * one look lays out the same on both.
 */
const VIEW = [
  "display: flex",
  "flex-direction: column",
  "flex-shrink: 0",
  "min-width: 0",
];

/** And what it gives words: a block of them, with no room of its own. */
const WORDS = ["margin: 0", "flex-shrink: 0", "min-width: 0"];

const BASE = { box: VIEW, words: WORDS, run: [], shape: [] };

/**
 * React Native also places every view for what is laid over it. Here only a
 * look that lays a part over another does: a browser draws whatever is placed
 * over what isn't, so any other mark in a row would take the press from the
 * row's own link, which is stretched under it.
 */
const PLACED = "position: relative";
const placesParts = (it: Look) =>
  Object.keys(it.parts).some((part) =>
    rulesOf(it, part).some(({ style }) => style.position),
  );

const block = (selector: string, lines: readonly string[]) =>
  [`  ${selector} {`, ...lines.map((line) => `    ${line};`), "  }"].join("\n");

/** One that can't be pressed answers neither the pointer nor the press. */
const ANSWERS = ':not(:disabled, [aria-disabled="true"])';
/** The browser's own word for each state a control is in while it is used. */
const WHILE: Record<Live, string> = {
  hover: `:hover${ANSWERS}`,
  // The one row a list points at, by the pointer or the arrow keys.
  lit: ':is([data-highlighted], [data-selected="true"])',
  press: `:active${ANSWERS}`,
  // Typed in: itself, or the field inside it.
  focus: ":focus-within",
  // What it opens is open, or it is a toggle that is on.
  open: ':is([data-state="open"], [aria-pressed="true"])',
};
/** A touch leaves its last target hovered, so only a real pointer hovers. */
const pointed = (rule: string) =>
  [
    "  @media (hover: hover) {",
    ...rule.split("\n").map((line) => `  ${line}`),
    "  }",
  ].join("\n");

export function cssOf(it: Look): string {
  const placed = placesParts(it) ? [PLACED] : [];
  const rules = Object.keys(it.parts).flatMap((part) => {
    const at = partClass(it.name, part);
    const base = BASE[kindOf(it, part)];
    return [
      ...(base.length ? [block(`.${at}`, [...placed, ...base])] : []),
      ...rulesOf(it, part)
        .filter(({ style }) => Object.keys(style).length > 0)
        .map(({ of, style }) => {
          // `:where()` weighs nothing, so every rule weighs one class and the
          // look's own order is the only order.
          if (!of) return block(`.${at}`, declarations(style));
          const { variant, option } = of;
          const while_ = isLive(variant) ? WHILE[variant] : "";
          const rule = block(
            `.${at}:where(.${pickClass(at, variant, option)}${while_})`,
            declarations(style),
          );
          return variant === "hover" ? pointed(rule) : rule;
        }),
    ];
  });
  return [
    `/* GENERATED from ${it.name}.look.ts. Don't edit: npm run looks:write -w packages/ui */`,
    "@layer components {",
    ...rules,
    "}",
    "",
  ].join("\n");
}
