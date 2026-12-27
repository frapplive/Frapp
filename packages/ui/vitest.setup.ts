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
      "RadialGradient",
      "Rect",
      "Stop",
    ].map((name) => [name, name]),
  ),
}));

// Nothing moves here: a value holds what it was last given, and an animation
// is where it ends.
vi.mock("react-native-reanimated", () => ({
  default: { View: "Animated.View" },
  cancelAnimation: vi.fn(),
  Easing: { linear: "linear" },
  useAnimatedStyle: (styleOf: () => object) => styleOf(),
  useSharedValue: (first: unknown) => {
    let held = first;
    return { get: () => held, set: (next: unknown) => void (held = next) };
  },
  withRepeat: vi.fn((value: unknown) => value),
  withTiming: vi.fn((value: unknown) => value),
}));
