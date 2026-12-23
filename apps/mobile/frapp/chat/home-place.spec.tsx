import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReadsState } from "@repo/hooks/first-try";
import { HomePlacesProvider, type HomeHeights } from "@repo/hooks/home-places";

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

import { HomePlace } from "./home-place";

/** The section's place over the phone's channel list, web's `HomePlace` spec. */
let renderer: ReactTestRenderer | null = null;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

const settled = vi.fn();
const at = (
  state: ReadsState,
  {
    held = {},
    asLoaded,
    section,
  }: {
    held?: HomeHeights;
    asLoaded?: boolean;
    section?: string;
  } = {},
) => (
  <HomePlacesProvider value={{ held, settled }}>
    <HomePlace part="now" state={state} asLoaded={asLoaded}>
      {section ?? null}
    </HomePlace>
  </HomePlacesProvider>
);
function draw(node: React.ReactElement) {
  act(() => {
    if (renderer) renderer.update(node);
    else renderer = create(node);
  });
  return renderer!.root.findAll(
    (view) =>
      typeof view.type === "string" &&
      typeof view.props.onLayout === "function",
  )[0]!;
}
const layout = (place: ReturnType<typeof draw>, height: number) =>
  act(() => place.props.onLayout({ nativeEvent: { layout: { height } } }));

describe("HomePlace on the phone (#7607)", () => {
  it("is as tall as last time while its reads are out, and lets go once they are in or failed", () => {
    const held = { now: 87 };
    const place = draw(at("coming", { held }));
    expect(place.props.style).toEqual({ minHeight: 87 });
    expect(place.children).toHaveLength(1);
    expect(
      draw(at("in", { held, section: "Chapter meeting" })).props.style,
    ).toBeUndefined();
    const missing = draw(at("missing", { held }));
    expect(missing.props.style).toBeUndefined();
    expect(missing.children).toHaveLength(0);
  });

  it("draws nothing where nothing was last time", () => {
    expect(draw(at("coming", { held: { now: 0 } })).children).toHaveLength(0);
  });

  it("says the height it settled at, but not one still coming or unfolded", () => {
    settled.mockClear();
    layout(draw(at("coming")), 40);
    layout(draw(at("in", { asLoaded: false, section: "Open" })), 200);
    expect(settled).not.toHaveBeenCalled();
    layout(draw(at("in", { section: "Chapter meeting" })), 64);
    expect(settled).toHaveBeenLastCalledWith("now", 64);
  });
});
