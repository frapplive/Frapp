import { color, eventTypeColor, radius, size, space } from "@repo/theme/tokens";
import { StyleSheet, type ViewStyle } from "react-native";
import {
  rulesOf,
  type Colour,
  type Length,
  type Look,
  type Picks,
  type Style,
  type Variants,
} from "./look";

const isStep = (key: Length): key is keyof typeof space => key in space;
const step = (key: keyof typeof space) => space[key];
const length = (key: Length) =>
  key === "full" ? "100%" : isStep(key) ? space[key] : size[key];
const colour = (key: Colour) =>
  key.startsWith("event.")
    ? eventTypeColor[key.slice("event.".length) as keyof typeof eventTypeColor]
    : color[key as keyof typeof color];
const asIs = <T>(value: T) => value;

const RESOLVE: {
  [K in keyof Style]-?: (value: NonNullable<Style[K]>) => ViewStyle[K];
} = {
  position: asIs,
  top: step,
  bottom: step,
  left: step,
  marginTop: step,
  paddingVertical: step,
  paddingHorizontal: step,
  paddingLeft: step,
  paddingRight: step,
  width: length,
  maxWidth: length,
  backgroundColor: colour,
  borderColor: colour,
  borderWidth: () => StyleSheet.hairlineWidth,
  borderRadius: (key) => radius[key],
  overflow: asIs,
};

const resolve = (style: Style): ViewStyle =>
  Object.fromEntries(
    Object.entries(style).map(([key, value]) => [
      key,
      (RESOLVE[key as keyof Style] as (value: unknown) => unknown)(value),
    ]),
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
>(it: Look<N, V, P>) {
  const parts = new Map(
    Object.keys(it.parts).map((part) => {
      const rules = rulesOf(it, part);
      const sheet = StyleSheet.create(
        Object.fromEntries(rules.map(({ style }, at) => [at, resolve(style)])),
      );
      return [part, rules.map(({ of }, at) => ({ of, style: sheet[at]! }))];
    }),
  );
  const drawn = new Map<string, { testID: string; style: ViewStyle[] }>();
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
      };
      drawn.set(key, props);
    }
    return props;
  };
}
