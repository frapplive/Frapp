import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));

import { messageMenuRows } from "@repo/chat-core/message-menu";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { messageSheetEntries } from "./message-sheet";

const rows = messageMenuRows({
  own: false,
  actions: { canEdit: false, canReply: true, canReport: true, canDelete: true },
  canCopyText: true,
  saved: false,
  canPin: true,
  pinned: true,
  canMarkUnread: true,
  canCopyLink: true,
  canThread: true,
  canRemind: true,
  canClosePoll: false,
  canForward: true,
  // The phone's place for Forward: the main group (#7028).
  forwardIn: "main",
});

describe("the phone's message sheet rows", () => {
  it("keeps web's order and words, Forward after Reply in thread, with a line only before Report", () => {
    const all = () => undefined;
    const entries = messageSheetEntries(rows, {
      reply: all,
      replyInThread: all,
      copyText: all,
      save: all,
      unpin: all,
      remindMe: all,
      markUnread: all,
      forward: all,
      copyLink: all,
      report: all,
      delete: all,
    });
    expect(
      entries.map((entry) => (entry === "separator" ? "—" : entry.label)),
    ).toEqual([
      MESSAGE_MENU_WORDS.reply,
      MESSAGE_MENU_WORDS.replyInThread,
      MESSAGE_MENU_WORDS.forward,
      MESSAGE_MENU_WORDS.copyText,
      MESSAGE_MENU_WORDS.save,
      MESSAGE_MENU_WORDS.unpin,
      MESSAGE_MENU_WORDS.remindMe,
      MESSAGE_MENU_WORDS.markUnread,
      MESSAGE_MENU_WORDS.copyLink,
      "—",
      MESSAGE_MENU_WORDS.report,
      MESSAGE_MENU_WORDS.delete,
    ]);
    const remove = entries.at(-1);
    expect(remove !== "separator" && remove?.danger).toBe(true);
  });

  it("draws no row whose screen hasn't landed, and no empty group", () => {
    const entries = messageSheetEntries(rows, {
      copyText: () => undefined,
      report: () => undefined,
    });
    expect(
      entries.map((entry) => (entry === "separator" ? "—" : entry.label)),
    ).toEqual([MESSAGE_MENU_WORDS.copyText, "—", MESSAGE_MENU_WORDS.report]);
  });
});
