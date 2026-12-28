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

/** For specs: what each drawing of a component put on the screen. */

export function draw<P extends object>(
  Drawing: ComponentType<P>,
  props: P,
): ReactTestInstance {
  let drawn: ReactTestRenderer;
  act(() => {
    drawn = create(createElement(Drawing, props));
  });
  return drawn!.root;
}

/** Every line of words a drawing puts on the screen, in order. */
export const words = (root: ReactTestInstance) =>
  root
    .findAll(() => true)
    .flatMap(({ children }) =>
      children.filter((child) => typeof child === "string" && child.trim()),
    );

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
      return part ? [{ part, worn }] : [];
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
      styleOf(
        part,
        {
          ...Object.fromEntries(
            options.filter(
              ([variant, option]) =>
                (!isLive(variant) || variant === live) &&
                worn.includes(pickClass(worn[0]!, variant, option)),
            ),
          ),
          ...apart,
        },
      ),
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
