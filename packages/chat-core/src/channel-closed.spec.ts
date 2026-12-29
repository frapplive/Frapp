import { describe, expect, it } from "vitest";
import { channelClosedLine } from "./channel-closed";

describe("why a member can't post", () => {
  it.each([
    [{}, "Only some roles post here."],
    [{ archived_at: null, is_audit_log: false }, "Only some roles post here."],
    [{ is_audit_log: true }, "Only Frapp posts here."],
    [{ type: "COUNCIL_ANNOUNCEMENTS" }, "Only the council posts here."],
    [
      { archived_at: "2026-12-01T00:00:00Z", is_audit_log: false },
      "Everyone else left, so this conversation is archived.",
    ],
  ])("%o says %s", (channel, line) => {
    expect(channelClosedLine(channel)).toBe(line);
  });
});
