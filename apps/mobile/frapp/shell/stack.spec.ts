import { describe, expect, it } from "vitest";
import { channelPath } from "./places";
import { channelScreenOptions } from "./stack";

/** Params as the router reads them off a path the shell built. */
function paramsOf(path: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(path.split("?")[1]));
}

/** Every open of a channel slides in, except the swipe's with reduced motion. */
describe("how a channel comes in", () => {
  it("has no slide when the swipe opens it with reduced motion on (#7155)", () => {
    const path = channelPath("ch1", undefined, { still: true, resume: true });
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
