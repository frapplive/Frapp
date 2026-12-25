import { Platform } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flatStyle } from "@/test/flat-style";
import { timing } from "@repo/theme/phone";
import { DoorLight, doorLight } from "./door-light";

vi.mock("./house-still", async (actual) => ({
  ...(await actual<object>()),
  houseStill: () => 1,
}));

// Android took the sign-in screens down before the app was on the screen: a
// member signing back in went from the open door to a dark screen.
describe("the light inside the door, over the app while it opens", () => {
  let tree: ReactTestRenderer;
  let frames: (() => void)[] = [];
  const frame = () => act(() => frames.splice(0).forEach((draw) => draw()));
  const light = () => tree.root.findAllByProps({ testID: "door-light" });
  const on = (os: "android" | "ios") =>
    vi.spyOn(Platform, "OS", "get").mockReturnValue(os);

  beforeEach(() => {
    vi.useFakeTimers();
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (draw: () => void) =>
      frames.push(draw),
    );
    on("android");
    act(() => {
      tree = create(<DoorLight />);
    });
  });
  afterEach(() => {
    act(() => void vi.advanceTimersByTime(timing.houseStays));
    act(() => doorLight.notNeeded());
    expect(light()).toHaveLength(0);
    act(() => tree.unmount());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("is loaded out of sight, shown as they go in, and gone once the app has drawn", () => {
    expect(light()).toHaveLength(0);
    act(() => doorLight.ready());
    expect(flatStyle(light()[0]!.props.style).opacity).toBe(0);
    act(() => doorLight.on());
    expect(flatStyle(light()[0]!.props.style).opacity).toBeUndefined();
    act(() => doorLight.appIsUp());
    frame();
    frame();
    expect(light().length).toBeGreaterThan(0);
    frame();
    expect(light()).toHaveLength(0);
  });

  it("never stays for long, whatever the app does", () => {
    act(() => doorLight.on());
    act(() => void vi.advanceTimersByTime(timing.houseStays - 1));
    expect(light().length).toBeGreaterThan(0);
    act(() => void vi.advanceTimersByTime(1));
    expect(light()).toHaveLength(0);
  });

  it("goes unseen when they never went in", () => {
    act(() => doorLight.ready());
    act(() => doorLight.notNeeded());
    expect(light()).toHaveLength(0);
  });

  it("isn't there for a phone that opened already signed in", () => {
    act(() => doorLight.appIsUp());
    expect(frames).toHaveLength(0);
    expect(light()).toHaveLength(0);
  });

  it("isn't there on an iPhone, which keeps the drawing until the app is over it", () => {
    on("ios");
    act(() => doorLight.ready());
    act(() => doorLight.on());
    expect(light()).toHaveLength(0);
  });
});
