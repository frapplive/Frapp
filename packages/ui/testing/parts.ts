import { createElement, type ComponentType } from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import { partClass, pickClass } from "../src/look/class-name";
import { isLive, type Live, type Look } from "../src/look/look";
import { phoneLook } from "../src/look/phone";
import { refuseAstray } from "./placed";

/** For specs: what each drawing of a component put on the screen. */

export function draw<P extends object>(
  Drawing: ComponentType<P>,
  props: P,
): ReactTestInstance {
  let drawn: ReactTestRenderer;
  act(() => {
    drawn = create(createElement(Drawing, props));
  });
  refuseAstray(drawn!.root);
  return drawn!.root;
}

/** Every line of words a drawing puts on the screen, in order. */
export const words = (root: ReactTestInstance) =>
  root
    .findAll(() => true)
    .flatMap(({ children }) =>
      children.filter((child) => typeof child === "string" && child.trim()),
    );

/** All it says, in the order it is read: `words` lists nested runs after. */
export const said = (at: ReactTestInstance | string): string =>
  typeof at === "string" ? at : at.children.map(said).join("");

/**
 * A class of its own that says what the look says of that part. A class always
 * wins on web, so the look's own (a hover's fill, a press's fade) never shows.
 */
const OWN_CLASS_SAYS: readonly [RegExp, string][] = [
  [/^fr:bg-/, "backgroundColor"],
  [/^fr:(no-)?underline$/, "textDecorationLine"],
  [/^fr:rounded/, "borderRadius"],
  [/^fr:opacity-/, "opacity"],
  [/^fr:text-(text|accent|on|inherit)/, "color"],
  [/^fr:h-/, "height"],
  [/^fr:gap-/, "gap"],
];
/** A list's or a button's own reset to none, over room the look gives it. */
const RESETS_ROOM = "fr:p-0";
const hasRoom = (style: object) =>
  Object.entries(style).some(
    ([key, value]) => key.startsWith("padding") && value !== 0,
  );
function refuseClassesOver(it: Look, part: string, worn: readonly string[]) {
  const { base = {}, when = {} } = it.parts[part]!;
  const said = new Set(
    [base, ...Object.values(when).flatMap((all) => Object.values(all ?? {}))]
      .map((style) => Object.keys(style ?? {}))
      .flat(),
  );
  for (const [own, key] of OWN_CLASS_SAYS) {
    const over = worn.find((name) => own.test(name));
    if (over && said.has(key)) {
      throw new Error(
        `${it.name}.${part} wears ${over}, which hides the look's ${key}`,
      );
    }
  }
  if (worn.includes(RESETS_ROOM) && hasRoom(base)) {
    throw new Error(
      `${it.name}.${part} wears ${RESETS_ROOM}, which hides the look's padding`,
    );
  }
  // The reach's own `relative` is a class too, so a part its look places has
  // to say so again beside it.
  const moved =
    said.has("position") &&
    worn.includes("fr:[:where(&)]:relative") &&
    !worn.includes("fr:absolute");
  if (moved) {
    throw new Error(
      `${it.name}.${part} wears the reach, which undoes the look's position: add fr:absolute`,
    );
  }
}

/** Each part a web drawing shows, in order, and the options it wears. */
function drawnOnWeb(it: Look, root: ReactTestInstance) {
  const named = new Map(
    Object.keys(it.parts).map((part) => [partClass(it.name, part), part]),
  );
  return root
    .findAll(({ type }) => typeof type === "string")
    .flatMap(({ props: { className } }) => {
      const worn = String(className ?? "").split(" ");
      const part = named.get(worn[0]!);
      if (!part) return [];
      refuseClassesOver(it, part, worn);
      return [{ part, worn }];
    });
}

/** The look's parts a web drawing shows, in order, by its class names. */
export const partsOnWeb = (it: Look, root: ReactTestInstance) =>
  drawnOnWeb(it, root).map(({ part }) => part);

/** What a style draws, all as one: a control's at rest, unless it is pressed. */
const flat = (style: unknown, pressed = false) =>
  StyleSheet.flatten(
    typeof style === "function" ? style({ pressed }) : style,
  ) as Record<string, unknown>;

/** Each part a phone drawing shows, in order, by its test ids. */
function drawnOnPhone(it: Look, root: ReactTestInstance, pressed = false) {
  const seen = new Set<ReactTestInstance>();
  return (
    root
      .findAll(({ props: { testID } }) =>
        String(testID ?? "").startsWith(`${it.name}.`),
      )
      // A component hands its test id on to what it draws: count it once.
      .filter((at) => {
        const inner =
          at.parent &&
          seen.has(at.parent) &&
          at.parent.props.testID === at.props.testID;
        seen.add(at);
        return !inner;
      })
      .map((at) => ({
        part: (at.props.testID as string).slice(it.name.length + 1),
        style: flat(at.props.style, pressed),
      }))
  );
}

/** The look's parts a phone drawing shows, in order, by its test ids. */
export const partsOnPhone = (it: Look, root: ReactTestInstance) =>
  drawnOnPhone(it, root).map(({ part }) => part);

/**
 * Each part both drawings show, as the phone draws it: web's by the options
 * its classes name. Equal when neither drawing forgets one the other gives.
 * At rest, or in one of the states a control is in while it is used (`LIVE`),
 * whose classes web wears all along. `apart` is what the phone picks for a
 * finger and web never does.
 */
export function drawnAlike(
  it: Look,
  web: ReactTestInstance,
  phone: ReactTestInstance,
  live?: Live,
  apart: Record<string, string> = {},
) {
  const ui = phoneLook(it);
  const styleOf = (part: string, picks: Record<string, string>) =>
    StyleSheet.flatten(ui(part, picks).style) as Record<string, unknown>;
  const options = Object.entries(it.variants).flatMap(([variant, all]) =>
    all.map((option) => [variant, option] as const),
  );
  return {
    onWeb: drawnOnWeb(it, web).map(({ part, worn }) => [
      part,
      styleOf(part, {
        ...Object.fromEntries(
          options.filter(
            ([variant, option]) =>
              (!isLive(variant) || variant === live) &&
              worn.includes(pickClass(worn[0]!, variant, option)),
          ),
        ),
        ...apart,
      }),
    ]),
    onPhone: drawnOnPhone(it, phone, live === "press").map(
      ({ part, style }) => {
        // A drawing may add a width of its own, which is no look's to say.
        const said = new Set(
          [{}, ...options.map(([variant, option]) => ({ [variant]: option }))]
            .map((picks) => styleOf(part, picks))
            .flatMap(Object.keys),
        );
        return [
          part,
          Object.fromEntries(
            Object.entries(style).filter(([key]) => said.has(key)),
          ),
        ];
      },
    ),
  };
}

/** How the phone draws a part, all its styles as one. */
export const styleOnPhone = (
  it: Look,
  root: ReactTestInstance,
  part: string,
): ViewStyle & TextStyle =>
  flat(
    root.findAll(({ props: { testID } }) => testID === `${it.name}.${part}`)[0]!
      .props.style,
  );
