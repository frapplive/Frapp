import { describe, expect, it } from "vitest";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import type { BlockState } from "./blocks";
import {
  canMentionSender,
  flagChoices,
  flagPicked,
  senderTarget,
  starrableGif,
} from "./message-extras";
import { normalizeRow, type ChatMessage } from "./types";

const ready: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};

const message = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  ...normalizeRow({
    id: "m1",
    channel_id: "c1",
    sender_id: "sam",
    content: "hi",
    created_at: "2026-12-10T12:00:00Z",
  } as Parameters<typeof normalizeRow>[0]),
  ...overrides,
});

const GIF = {
  provider: "klipy",
  id: "g1",
  title: "",
  url: "https://static.klipy.com/g.webp",
  width: 1,
  height: 1,
};

describe("flagChoices (#3921, #7590)", () => {
  it("lists every flag, Important first, with no Remove flag on an unflagged message", () => {
    const choices = flagChoices(null, false);
    expect(choices[0]).toMatchObject({ kind: "flag", flag: "important" });
    expect(choices).not.toContainEqual({ kind: "remove" });
    expect(choices).not.toContain("separator");
  });

  it("ticks the current flag and ends with Remove flag under a line", () => {
    const choices = flagChoices("important", false);
    expect(choices[0]).toMatchObject({ flag: "important", checked: true });
    expect(choices.slice(-2)).toEqual(["separator", { kind: "remove" }]);
  });

  it("offers only Remove flag in the audit log", () => {
    expect(flagChoices("important", true)).toEqual([{ kind: "remove" }]);
    expect(flagChoices(null, true)).toEqual([]);
  });

  it("takes a flag off when it is picked again, or Remove flag is", () => {
    const [important] = flagChoices("important", false);
    if (!important || important === "separator") throw new Error("no flag");
    expect(flagPicked("important", important)).toBeNull();
    expect(flagPicked(null, important)).toBe("important");
    expect(flagPicked("important", { kind: "remove" })).toBeNull();
  });
});

describe("canMentionSender", () => {
  it("offers Mention on someone else's named message where the viewer can write", () => {
    expect(canMentionSender(message(), "me", "Sam", true)).toBe(true);
  });

  it("never on Frapp's own posts, your own, an unnamed sender, or where you can't write", () => {
    const system = message({ sender_id: SYSTEM_SENDER_ID });
    expect(canMentionSender(system, "me", "Frapp", true)).toBe(false);
    expect(canMentionSender(message(), "sam", "Sam", true)).toBe(false);
    expect(canMentionSender(message(), "me", null, true)).toBe(false);
    expect(canMentionSender(message(), "me", "Sam", false)).toBe(false);
  });
});

describe("senderTarget", () => {
  it("says they stay in the directory only when the roster lists them", () => {
    expect(senderTarget(message(), "Sam", () => true)).toEqual({
      userId: "sam",
      name: "Sam",
      inDirectory: true,
    });
    expect(senderTarget(message(), null, () => null)).toEqual({
      userId: "sam",
      name: "this member",
      inDirectory: false,
    });
    expect(
      senderTarget(message({ sender_id: null }), null, () => true),
    ).toBeNull();
  });
});

describe("starrableGif", () => {
  const on = { available: true, provider: "Klipy" };

  it("offers a GIF message's GIF from the provider in use", () => {
    expect(starrableGif(message({ gif: GIF }), ready, "me", on)).toEqual(GIF);
  });

  it("offers nothing where GIFs are off, or from another provider", () => {
    expect(
      starrableGif(message({ gif: GIF }), ready, "me", {
        ...on,
        available: false,
      }),
    ).toBeNull();
    expect(
      starrableGif(message({ gif: GIF }), ready, "me", {
        ...on,
        provider: "Tenor",
      }),
    ).toBeNull();
    expect(starrableGif(message(), ready, "me", on)).toBeNull();
  });
});
