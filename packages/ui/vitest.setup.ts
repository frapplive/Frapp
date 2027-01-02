import { createContext, useRef } from "react";
import { vi } from "vitest";

// `react-native-svg` ships as source no test runner loads. A shape is an
// element of its name, holding the props a drawing gave it.
vi.mock("react-native-svg", () => ({
  default: "Svg",
  ...Object.fromEntries(
    [
      "Circle",
      "Defs",
      "Ellipse",
      "G",
      "Line",
      "LinearGradient",
      "Path",
      "Pattern",
      "RadialGradient",
      "Rect",
      "Stop",
      "Text",
    ].map((name) => [name, name]),
  ),
}));

// A field is an element of its name: the web one reads the page around it.
vi.mock("react-native", async (real) => ({
  ...(await real<object>()),
  TextInput: "TextInput",
}));

// Nothing moves here: a value holds what it was last given, and an animation
// is where it ends.
vi.mock("react-native-reanimated", () => ({
  default: { View: "Animated.View" },
  ...Object.fromEntries(
    ["FadeIn", "FadeInUp", "FadeOut", "FadeOutUp"].map((name) => [
      name,
      { duration: () => name },
    ]),
  ),
  cancelAnimation: vi.fn(),
  Easing: {
    linear: "linear",
    ease: "ease",
    inOut: () => "inOut",
    bezier: () => "bezier",
  },
  ReduceMotion: { Never: "never" },
  interpolate: (at: number, from: number[], to: number[]) =>
    to[from.indexOf(at)],
  // No page to measure a view on, and no frames.
  measure: vi.fn(() => null),
  scrollTo: vi.fn(),
  useAnimatedRef: () => vi.fn(),
  useFrameCallback: vi.fn(() => ({ setActive: vi.fn() })),
  useAnimatedStyle: (styleOf: () => object) => styleOf(),
  // Worked out afresh at each read.
  useDerivedValue: (valueOf: () => unknown) => ({ get: valueOf }),
  useReducedMotion: () => false,
  useSharedValue: <T>(first: T) =>
    useRef(
      (() => {
        let held = first;
        return {
          get: () => held,
          set: (next: T) => void (held = next),
          modify: (change: (now: T) => T) => void (held = change(held)),
        };
      })(),
    ).current,
  withDelay: vi.fn((_: number, value: unknown) => value),
  withRepeat: vi.fn((value: unknown) => value),
  withSequence: (...values: unknown[]) => values.at(-1),
  withTiming: vi.fn((value: unknown) => value),
}));

// There is one thread here: a call to the other one runs at once.
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: <A extends unknown[]>(call: (...args: A) => void, ...args: A) =>
    call(...args),
}));

// A screen with no notch.
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

// Its real module graph doesn't parse here. No screen is around a part drawn
// alone, as in a sheet on a phone.
vi.mock("expo-router/react-navigation", () => ({
  NavigationContainerRefContext: createContext(undefined),
  NavigationContext: createContext(undefined),
}));

// What a dialog leaves behind it, out of focus, and what glass is over.
vi.mock("expo-blur", () => ({
  BlurTargetView: "BlurTargetView",
  BlurView: "BlurView",
}));
vi.mock("expo-glass-effect", () => ({
  GlassView: "GlassView",
  isLiquidGlassAvailable: () => false,
}));

// A picture is an element of its name, as on the phone's own suite.
vi.mock("expo-image", () => ({ Image: "ExpoImage" }));

// The phone's own calendar and clock: an element of its name, and Android's
// dialog as a spy.
vi.mock("@react-native-community/datetimepicker", () => ({
  default: "DateTimePicker",
  DateTimePickerAndroid: { open: vi.fn() },
}));
