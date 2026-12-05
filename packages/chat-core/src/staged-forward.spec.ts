import { describe, expect, it } from "vitest";
import type { ForwardTarget } from "./forward";
import { stageForward, takeStagedForward } from "./staged-forward";

const target: ForwardTarget = {
  messageId: "m1",
  preview: {
    message_id: "m1",
    channel_id: "c1",
    sender_id: "u2",
    author_name: null,
    content: "the van leaves at six",
    gif: null,
    attachment_count: 0,
    created_at: "2026-12-01T18:00:00.000Z",
    deleted: false,
    sender_blocked: false,
  },
  hidden: null,
};

describe("a forward on its way to the conversation picked (#6524)", () => {
  it("is handed to that conversation, once", () => {
    stageForward("c2", target);
    expect(takeStagedForward("c2")).toBe(target);
    expect(takeStagedForward("c2")).toBeNull();
  });

  it("is dropped when another conversation opens first, so it never turns up later", () => {
    stageForward("c2", target);
    expect(takeStagedForward("c3")).toBeNull();
    expect(takeStagedForward("c2")).toBeNull();
  });

  it("keeps only the last one picked", () => {
    stageForward("c2", target);
    const later = { ...target, messageId: "m2" };
    stageForward("c3", later);
    expect(takeStagedForward("c3")).toBe(later);
  });
});
