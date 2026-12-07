import { describe, expect, it } from "vitest";
import { channelPath } from "./places";
import { channelScreenOptions } from "./stack";

/** Params as the router reads them off a path the shell built. */
function paramsOf(path: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(path.split("?")[1]));
}

/**
 * The launch jump to the last channel lands with no slide; every other open
 * of a channel slides in (#7153; `spec/ui/mobile/navigation.md` § Launch).
 */
describe("how a channel comes in", () => {
  it("lands with no slide when the launch jump opens it", () => {
    const path = channelPath("ch1", undefined, { landing: true });
    expect(channelScreenOptions({ route: { params: paramsOf(path) } })).toEqual(
      { animation: "none" },
    );
  });

  it("slides in from a press, a link or a search hit", () => {
    for (const path of [channelPath("ch1"), channelPath("ch1", "m1")]) {
      expect(
        channelScreenOptions({ route: { params: paramsOf(path) } }),
      ).toEqual({ animation: "default" });
    }
    expect(channelScreenOptions({ route: {} })).toEqual({
      animation: "default",
    });
  });
});
