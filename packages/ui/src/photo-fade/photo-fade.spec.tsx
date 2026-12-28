import { color } from "@repo/theme/tokens";
import { expect, it, vi } from "vitest";
import { draw } from "../../testing/parts";
import { PhotoFade as PhoneFade } from "./photo-fade.phone";
import { PhotoFade as WebFade } from "./photo-fade.web";

vi.mock("react-native-svg", () => ({
  default: "Svg",
  Defs: "Defs",
  LinearGradient: "LinearGradient",
  Rect: "Rect",
  Stop: "Stop",
}));

const stops = [
  { at: 0.25, dark: 0 },
  { at: 1, dark: 0.5 },
];

it("darkens a photo by the same steps on both, and takes no press", () => {
  const web = draw(WebFade, { stops }).findByType("span").props;
  expect(web.style.backgroundImage).toBe(
    `linear-gradient(to bottom, color-mix(in srgb, ${color.ground} 0%, transparent) 25%, color-mix(in srgb, ${color.ground} 50%, transparent) 100%)`,
  );
  expect(web.className).toContain("fr:pointer-events-none");

  const phone = draw(PhoneFade, { stops });
  const named = (name: string) =>
    phone.findAll(({ type }) => (type as unknown) === name);
  expect(
    named("Stop").map(({ props }) => [
      Number(props.offset),
      props.stopColor,
      props.stopOpacity,
    ]),
  ).toEqual(stops.map(({ at, dark }) => [at, color.ground, dark]));
  expect(named("Svg")[0]!.props.pointerEvents).toBe("none");
});
