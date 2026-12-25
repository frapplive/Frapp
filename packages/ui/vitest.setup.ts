import { vi } from "vitest";

// `react-native-svg` ships as source no test runner loads. A shape is an element of its name,
// holding the props a drawing gave it.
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
