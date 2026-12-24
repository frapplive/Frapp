import { describe, expect, it } from "vitest";
import { channelDescription, isSystemChannel } from "./channel-start";

describe("channelDescription", () => {
  it("trims a description, and is null for a blank one", () => {
    expect(channelDescription("  Planning  ")).toBe("Planning");
    expect(channelDescription("   ")).toBeNull();
    expect(channelDescription(null)).toBeNull();
    expect(channelDescription(undefined)).toBeNull();
  });
});

describe("isSystemChannel", () => {
  it("is the audit log's mirror alone", () => {
    expect(isSystemChannel({ name: "chapter-audit" })).toBe(true);
    expect(isSystemChannel({ name: "general" })).toBe(false);
  });
});
