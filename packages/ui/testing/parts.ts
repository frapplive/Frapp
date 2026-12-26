import { createElement, type ComponentType } from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import type { Look } from "../src/look/look";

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
    .findAll(({ type }) => typeof type === "string")
    .flatMap(({ children }) =>
      children.filter((child) => typeof child === "string" && child.trim()),
    );

const kebab = (part: string) =>
  part.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** The look's parts a web drawing shows, in order, by its class names. */
export function partsOnWeb(it: Look, root: ReactTestInstance) {
  const named = new Map(
    Object.keys(it.parts).map((part) => [kebab(part), part]),
  );
  return root
    .findAll(({ type }) => typeof type === "string")
    .map(
      ({ props: { className } }) =>
        new RegExp(`^ui-${it.name}-([a-z-]+?)(?: |$)`).exec(
          className ?? "",
        )?.[1],
    )
    .filter((name) => name !== undefined)
    .map((name) => named.get(name));
}

/** The look's parts a phone drawing shows, in order, by its test ids. */
export function partsOnPhone(it: Look, root: ReactTestInstance) {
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
      .map((at) => (at.props.testID as string).slice(it.name.length + 1))
  );
}

/** How the phone draws a part, all its styles as one. */
export const styleOnPhone = (
  it: Look,
  root: ReactTestInstance,
  part: string,
): ViewStyle & TextStyle =>
  StyleSheet.flatten(
    root.findAll(({ props: { testID } }) => testID === `${it.name}.${part}`)[0]!
      .props.style,
  );
