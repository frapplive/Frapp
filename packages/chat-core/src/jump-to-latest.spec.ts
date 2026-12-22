import { describe, expect, it } from "vitest";
import { jumpToLatestLabel } from "./jump-to-latest";

describe("jumpToLatestLabel", () => {
  it("says when something new landed below", () => {
    expect(jumpToLatestLabel(false)).toBe("Jump to latest");
    expect(jumpToLatestLabel(true)).toBe("New messages. Jump to latest");
  });
});
