import { withRepeat } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { liveDotLook } from "./live-dot.look";
import { LiveDot as PhoneDot } from "./live-dot.phone";
import { liveDotStates } from "./live-dot.states";
import { LiveDot as WebDot } from "./live-dot.web";

const around = vi.hoisted(() => ({ reduceMotion: false }));
vi.mock("../around/around.phone", () => ({ useUi: () => around }));
afterEach(() => {
  around.reduceMotion = false;
  vi.mocked(withRepeat).mockClear();
});

describe.each(Object.entries(liveDotStates))("%s", (_, state) => {
  it("looks alike and says the same on both", () => {
    const web = draw(WebDot, state);
    const phone = draw(PhoneDot, state);
    const { onWeb, onPhone } = drawnAlike(liveDotLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    const labels = (root: typeof web, key: string) =>
      root.findAll(({ props }) => !!props[key]).map(({ props }) => props[key]);
    const said = state.label ? [state.label] : [];
    expect([...new Set(labels(web.parent ?? web, "aria-label"))]).toEqual(said);
    expect([...new Set(labels(phone, "accessibilityLabel"))]).toEqual(said);
  });

  it("breathes only while it is live", () => {
    const live = state.tone === "live";
    expect(
      draw(WebDot, state)
        .findByType("span")
        .props.className.includes("breathe"),
    ).toBe(live);
    draw(PhoneDot, state);
    expect(withRepeat).toHaveBeenCalledTimes(live ? 1 : 0);
  });
});

it("holds still for someone who asked for less motion", () => {
  around.reduceMotion = true;
  draw(PhoneDot, { tone: "live" });
  expect(withRepeat).not.toHaveBeenCalled();
  expect(
    draw(WebDot, { tone: "live" }).findByType("span").props.className,
  ).toContain("fr:motion-reduce:animate-none");
});
