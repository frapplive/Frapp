import { describe, expect, it } from "vitest";
import { parseUpdateStatus, promptFor } from "./update-ready";

describe("parseUpdateStatus", () => {
  it("takes only a well-formed status from the shell", () => {
    expect(parseUpdateStatus({ updates: true, ready: "0.1.3120", failing: false })).toEqual({
      updates: true,
      ready: "0.1.3120",
      failing: false,
    });
    expect(parseUpdateStatus({ updates: true, ready: null, failing: false })?.ready).toBeNull();
    expect(parseUpdateStatus(null)).toBeNull();
    expect(parseUpdateStatus({ updates: true, ready: "0.1.3120<b>", failing: false })).toBeNull();
    expect(parseUpdateStatus({ updates: "yes", ready: null, failing: false })).toBeNull();
  });
});

describe("promptFor", () => {
  it("offers Restart once an update waits, the download only when the copy can't update itself, else nothing", () => {
    expect(promptFor({ updates: true, ready: "0.1.3120", failing: false })).toBe("restart");
    expect(promptFor({ updates: true, ready: null, failing: false })).toBeNull();
    expect(promptFor({ updates: true, ready: null, failing: true })).toBe("download");
    expect(promptFor({ updates: false, ready: null, failing: false })).toBe("download");
    expect(promptFor(null)).toBeNull();
  });
});
