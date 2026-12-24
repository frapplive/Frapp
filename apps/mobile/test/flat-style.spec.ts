import { describe, expect, it } from "vitest";
import { flatStyle } from "./flat-style";

// Every phone spec reads a drawn style through this (#3441), so a check is
// only as strong as the merge it does.
describe("flatStyle", () => {
  it("hands back one style as it is", () => {
    expect(flatStyle({ opacity: 0.5 })).toEqual({ opacity: 0.5 });
  });

  it("merges nested arrays left to right, a later entry winning", () => {
    expect(
      flatStyle([
        { color: "a", opacity: 1 },
        [{ color: "b" }, [{ height: 4 }]],
      ]),
    ).toEqual({ color: "b", opacity: 1, height: 4 });
  });

  it("skips the entries React Native skips", () => {
    expect(flatStyle([null, undefined, false, { width: 2 }, 0, ""])).toEqual({
      width: 2,
    });
    expect(flatStyle(null)).toEqual({});
    expect(flatStyle(undefined)).toEqual({});
  });

  it("calls a pressable's style with whether it is pressed", () => {
    const style = ({ pressed }: { pressed: boolean }) => [
      { opacity: 1 },
      pressed && { opacity: 0.6 },
    ];
    expect(flatStyle(style)).toEqual({ opacity: 1 });
    expect(flatStyle(style, true)).toEqual({ opacity: 0.6 });
  });
});
