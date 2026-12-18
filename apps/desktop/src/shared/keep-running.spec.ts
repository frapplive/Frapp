import { describe, expect, it } from "vitest";
import { KEEP_RUNNING_SWITCHES } from "./keep-running";

describe("KEEP_RUNNING_SWITCHES", () => {
  it("never reports a hidden or covered window to the page as visible", () => {
    // The web app leaves a channel's presence and stops marking messages read
    // only when its page reads `hidden` (ADR-29 decision 6).
    expect(KEEP_RUNNING_SWITCHES).not.toContain("disable-backgrounding-occluded-windows");
  });
});
