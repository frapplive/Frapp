import { describe, expect, it } from "vitest";
import {
  editTargetFor,
  replyAuthorLook,
  replyTarget,
  targetDeleted,
} from "./composer-target";
import type { ChatMessage } from "./types";

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m2",
    channel_id: "general",
    sender_id: "u1",
    content: "On it, I'll grab the trash bags",
    reply_to_id: null,
    is_deleted: false,
    ...overrides,
  } as ChatMessage;
}

const EVAN = {
  name: "Evan Kouzoukas",
  src: null,
  tint: { fill: "#4a1f2e", text: "#f0739a" },
  roleColor: "#f0739a",
};

describe("replyTarget (#8205)", () => {
  it("replies to the message itself, its name, look and one line", () => {
    expect(replyTarget(message(), "Jordan Hale", EVAN)).toEqual({
      kind: "reply",
      messageId: "m2",
      name: "Jordan Hale",
      text: "On it, I'll grab the trash bags",
      author: { src: null, tint: EVAN.tint, roleColor: "#f0739a" },
    });
  });

  it("replies to a reply as it is, not to its thread's root (Paul, 2026-12-17)", () => {
    const target = replyTarget(message({ reply_to_id: "m1" }), "Jordan", EVAN);
    expect(target.messageId).toBe("m2");
  });
});

describe("replyAuthorLook", () => {
  it("keeps the face and the role's colour, and reads a missing colour as none", () => {
    expect(
      replyAuthorLook({ src: "https://cdn.test/a.png", tint: null }),
    ).toEqual({
      src: "https://cdn.test/a.png",
      tint: null,
      roleColor: null,
    });
  });
});

describe("targetDeleted (#9020)", () => {
  const gone = [message({ is_deleted: true })];
  const forward = {
    kind: "forward",
    messageId: "m2",
    name: null,
    text: "Passed on",
  } as const;

  it("is a reply's or an edit's own message, deleted", () => {
    for (const target of [
      replyTarget(message(), "Jordan", EVAN),
      editTargetFor(message()),
    ]) {
      expect(targetDeleted(target, gone)).toBe(true);
      expect(targetDeleted(target, [message()])).toBe(false);
      expect(
        targetDeleted(target, [message({ id: "m3", is_deleted: true })]),
      ).toBe(false);
      expect(targetDeleted(target, [])).toBe(false);
    }
  });

  it("is never a forward, nor nothing", () => {
    expect(targetDeleted(forward, gone)).toBe(false);
    expect(targetDeleted(null, gone)).toBe(false);
  });
});
