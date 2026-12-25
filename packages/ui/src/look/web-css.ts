import { tokenName } from "@repo/theme/frapp-css";
import { partClass, pickClass } from "./class-name";
import {
  isWords,
  rulesOf,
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
const length = (key: Length) => (key === "full" ? "100%" : space(key));
const colour = (key: Colour) => token("color", key.replace(".", "-"));

const DECLARE: {
  [K in keyof Style]-?: (value: NonNullable<Style[K]>) => string;
} = {
  position: (value) => `position: ${value}`,
  top: (value) => `top: ${space(value)}`,
  bottom: (value) => `bottom: ${space(value)}`,
  left: (value) => `left: ${space(value)}`,
  marginTop: (value) => `margin-top: ${space(value)}`,
  paddingVertical: (value) => `padding-block: ${space(value)}`,
  paddingLeft: (value) => `padding-left: ${space(value)}`,
  paddingRight: (value) => `padding-right: ${space(value)}`,
  width: (value) => `width: ${length(value)}`,
  maxWidth: (value) => `max-width: ${length(value)}`,
  backgroundColor: (value) => `background-color: ${colour(value)}`,
  borderColor: (value) => `border-color: ${colour(value)}`,
  borderWidth: () => "border-width: 1px",
  borderRadius: (value) => `border-radius: ${token("radius", value)}`,
  overflow: (value) => `overflow: ${value}`,
  text: (role) =>
    [
      `font-size: ${token("text", role)}`,
      ...["line-height", "letter-spacing", "font-weight"].map(
        (key) => `${key}: var(--fr-text-${tokenName(role)}--${key})`,
      ),
    ].join(";\n    "),
  textWeight: (value) => `font-weight: ${token("font-weight", value)}`,
  color: (value) => `color: ${colour(value)}`,
};

/** A role says its own weight, so it is written first, whichever the look
 * names first: the phone reads the two the same way. */
const declarations = ({ text, ...style }: Style) =>
  Object.entries({ ...(text && { text }), ...style }).map(([key, value]) =>
    (DECLARE[key as keyof Style] as (value: unknown) => string)(value),
  );

/**
 * What React Native gives a view without being asked and a browser doesn't, so
 * one look lays out the same on both.
 */
const VIEW = [
  "position: relative",
  "display: flex",
  "flex-direction: column",
  "flex-shrink: 0",
  "min-width: 0",
];

/** And what it gives words: a block of them, with no room of its own. */
const WORDS = [
  "position: relative",
  "margin: 0",
  "flex-shrink: 0",
  "min-width: 0",
];

const block = (selector: string, lines: readonly string[]) =>
  [`  ${selector} {`, ...lines.map((line) => `    ${line};`), "  }"].join("\n");

export function cssOf(it: Look): string {
  const rules = Object.keys(it.parts).flatMap((part) => {
    const at = partClass(it.name, part);
    return [
      block(`.${at}`, isWords(it, part) ? WORDS : VIEW),
      ...rulesOf(it, part)
        .filter(({ style }) => Object.keys(style).length > 0)
        .map(({ of, style }) => {
          // `:where()` weighs nothing, so every rule weighs one class and the
          // look's own order is the only order.
          const when = of
            ? `:where(.${pickClass(at, of.variant, of.option)})`
            : "";
          return block(`.${at}${when}`, declarations(style));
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
