import { describe, expect, it } from "vitest";
import { stageMinutes, takeStagedMinutes } from "./staged-minutes";

const minutes = {
  meetingId: "m1",
  name: "Chapter",
  text: "Sunday, November 29 · Chapter meeting",
};

describe("minutes on their way to the conversation picked (#7285)", () => {
  it("are handed to that conversation, once", () => {
    stageMinutes("c2", minutes);
    expect(takeStagedMinutes("c2")).toBe(minutes);
    expect(takeStagedMinutes("c2")).toBeNull();
  });

  it("are dropped when another conversation opens first, so they never turn up later", () => {
    stageMinutes("c2", minutes);
    expect(takeStagedMinutes("c3")).toBeNull();
    expect(takeStagedMinutes("c2")).toBeNull();
  });
});
