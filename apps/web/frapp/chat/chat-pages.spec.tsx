import {
  sharedConversationFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import { describe, expect, it } from "vitest";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { conversationState, redirectTarget } from "./chat-pages";

/**
 * Which conversation `/chat` and `/messages` show for their address
 * (#6450's first slice). It keeps today's rules: the landing helpers are
 * `@repo/hooks`' own, specified there.
 */

function channel(
  overrides: Partial<ChatChannel> & { id: string },
): ChatChannel {
  return { name: overrides.id, type: "PUBLIC", ...overrides };
}

const GENERAL = channel({ id: "general", name: "general" });
const RUSH = channel({ id: "rush", name: "rush" });
const DM = channel({ id: "dm-1", name: "dm-1", type: "DM" });
const GROUP = channel({ id: "group-1", name: "group-1", type: "GROUP_DM" });
const ALL = [GENERAL, RUSH, DM, GROUP];

type Input = Parameters<typeof conversationState>[0];

function chat(overrides: Partial<Input> = {}) {
  return conversationState({
    view: "channels",
    named: null,
    loaded: true,
    land: true,
    candidates: [GENERAL, RUSH],
    all: ALL,
    last: null,
    reading: false,
    gone: true,
    failed: false,
    ...overrides,
  });
}

function messages(overrides: Partial<Input> = {}) {
  return chat({ view: "direct", candidates: [DM, GROUP], ...overrides });
}

describe("conversationState", () => {
  it("waits for the member's conversations before deciding anything", () => {
    expect(chat({ loaded: false, named: "rush" })).toEqual({ kind: "waiting" });
  });

  it("opens the channel the address names, by id or by name", () => {
    expect(chat({ named: "rush" })).toEqual({ kind: "open", channel: RUSH });
    expect(
      chat({ named: "Rush Week", all: [{ ...RUSH, name: "Rush Week" }] }),
    ).toMatchObject({ kind: "open", channel: { id: "rush" } });
  });

  it("never opens a channel between chapters by its name", () => {
    const shared = {
      ...sharedConversationFixture("shared", { name: "general" }),
      council: sharedListFixture([]).councils[0]!,
    } as ChatChannel;
    const all = [shared, GENERAL];
    expect(chat({ named: "general", all: [shared] })).toEqual({ kind: "gone" });
    expect(chat({ named: "shared", all })).toEqual({
      kind: "open",
      channel: shared,
    });
  });

  it("says a conversation the member's list doesn't have is gone", () => {
    expect(chat({ named: "somewhere-else" })).toEqual({ kind: "gone" });
  });

  it("moves a direct conversation named on chat to Messages, as today's chat does", () => {
    expect(chat({ named: "dm-1" })).toEqual({
      kind: "move",
      channelId: "dm-1",
      view: "direct",
    });
    expect(chat({ named: "group-1" })).toMatchObject({ view: "direct" });
  });

  it("moves a channel named on Messages to chat", () => {
    expect(messages({ named: "general" })).toEqual({
      kind: "move",
      channelId: "general",
      view: "channels",
    });
  });

  it("opens a direct conversation named on Messages", () => {
    expect(messages({ named: "dm-1" })).toEqual({ kind: "open", channel: DM });
  });

  it("waits for who is signed in before landing a bare address", () => {
    expect(chat({ last: undefined })).toEqual({ kind: "waiting" });
  });

  it("lands chat on the last channel, then the chapter's default", () => {
    expect(chat({ last: "rush" })).toEqual({ kind: "land", channelId: "rush" });
    expect(chat({ last: null })).toEqual({
      kind: "land",
      channelId: "general",
    });
  });

  it("waits for a last channel that may only be late, those between chapters coming after the chapter's own", () => {
    expect(chat({ last: "presidents", reading: true })).toEqual({
      kind: "waiting",
    });
    expect(chat({ last: "presidents", reading: false })).toEqual({
      kind: "land",
      channelId: "general",
    });
    // One it holds, or none, waits for nothing.
    for (const last of ["rush", null]) {
      expect(chat({ last, reading: true })).toMatchObject({ kind: "land" });
    }
  });

  it("lands Messages only on the last conversation, never on one never picked", () => {
    // Opening a conversation stamps it read, so landing on the first row
    // would mark someone's message read that the member never opened.
    expect(messages({ last: "group-1" })).toEqual({
      kind: "land",
      channelId: "group-1",
    });
    expect(messages({ last: null })).toEqual({ kind: "none" });
    expect(messages({ last: "gone-dm" })).toEqual({ kind: "none" });
  });

  it("lands nowhere where the page doesn't land (a narrow window)", () => {
    expect(messages({ land: false, last: "dm-1" })).toEqual({ kind: "none" });
    // A named conversation still opens there.
    expect(messages({ land: false, named: "dm-1" })).toMatchObject({
      kind: "open",
    });
  });
});

describe("a named conversation the list doesn't hold", () => {
  it("reads the list again before calling it gone, and says so when that fails", () => {
    const named = "new-dm";
    expect(chat({ named, gone: false })).toEqual({ kind: "checking" });
    expect(chat({ named, gone: false, failed: true })).toEqual({
      kind: "failed",
    });
    expect(chat({ named, gone: true })).toEqual({ kind: "gone" });
  });

  it("opens one the list does hold without reading it again", () => {
    expect(
      chat({ named: GENERAL.id, gone: false, failed: true }),
    ).toMatchObject({
      kind: "open",
    });
  });
});

describe("redirectTarget", () => {
  const named = { thread: "root-1", message: "m-9" };

  it("keeps the message a link named when the page lands on a conversation", () => {
    expect(
      redirectTarget({ kind: "land", channelId: "c1" }, "channels", named),
    ).toBe("/chat?channel=c1&message=m-9");
  });

  it("keeps the message and the thread when a conversation moves to its own page", () => {
    // A link to a direct message is written for /chat, and moves to Messages.
    expect(
      redirectTarget(
        { kind: "move", channelId: "dm-1", view: "direct" },
        "channels",
        named,
      ),
    ).toBe("/messages?channel=dm-1&thread=root-1&message=m-9");
  });

  it("adds nothing where the link named neither", () => {
    expect(
      redirectTarget({ kind: "land", channelId: "c1" }, "channels", {
        thread: null,
        message: null,
      }),
    ).toBe("/chat?channel=c1");
  });

  it("leaves the address alone otherwise", () => {
    expect(redirectTarget({ kind: "waiting" }, "channels", named)).toBeNull();
    expect(redirectTarget({ kind: "checking" }, "channels", named)).toBeNull();
  });
});
