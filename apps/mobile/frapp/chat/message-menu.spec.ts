import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

import {
  MESSAGE_MENU_ROW_LABELS,
  messageMenuRows,
} from "@repo/chat-core/message-menu";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { messageMenuEntries } from "./message-menu";

const shape = {
  own: false,
  actions: { canEdit: false, canReply: true, canReport: true, canDelete: true },
  canCopyText: true,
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
} as const;
const rows = messageMenuRows(shape);
const words = (entries: readonly MenuEntry[]) =>
  entries.map((entry) => (entry === "separator" ? "—" : entry.label));

describe("the phone's message menu", () => {
  it("has the four done most as tiles, the rest in web's order, and a line only before the last", () => {
    const go = () => undefined;
    const { tiles, entries } = messageMenuEntries(rows, {
      reply: go,
      replyInThread: go,
      copyText: go,
      unpin: go,
      remindMe: go,
      markUnread: go,
      forward: go,
      copyLink: go,
      report: go,
      delete: go,
    });
    expect(tiles.map((tile) => tile.word)).toEqual([
      "Reply",
      "Thread",
      "Forward",
      "Copy",
    ]);
    // A screen reader hears the row's whole name, as on web.
    expect(words(tiles)).toContain(MESSAGE_MENU_WORDS.replyInThread);
    expect(words(entries)).toEqual([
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

  it("puts what is done about someone behind one row, and Delete never in it", () => {
    const go = () => undefined;
    const { entries } = messageMenuEntries(
      {
        main: [],
        rare: [],
        last: ["report", "timeOut", "mute", "block", "delete"],
      },
      { report: go, mute: go, block: go, delete: go },
      { labels: { block: "Block Sam" } },
    );
    expect(words(entries)).toEqual([
      "Report, mute or block",
      MESSAGE_MENU_WORDS.delete,
    ]);
    const [about] = entries;
    expect(about !== "separator" && words(about?.submenu ?? [])).toEqual([
      MESSAGE_MENU_WORDS.report,
      MESSAGE_MENU_ROW_LABELS.mute,
      "Block Sam",
    ]);
  });

  it("opens a row's choices in the menu, with no handler of its own", () => {
    const choices = [
      {
        label: "Tomorrow",
        icon: "remind" as const,
        onSelect: () => undefined,
      },
    ];
    const { entries } = messageMenuEntries(
      rows,
      {},
      { submenus: { remindMe: choices } },
    );
    expect(entries).toMatchObject([
      { label: MESSAGE_MENU_WORDS.remindMe, submenu: choices },
    ]);
  });

  it("draws no row whose screen hasn't landed, no empty group, and few enough tiles as rows", () => {
    const { tiles, entries } = messageMenuEntries(rows, {
      copyText: () => undefined,
      report: () => undefined,
    });
    expect(tiles).toEqual([]);
    expect(words(entries)).toEqual([
      MESSAGE_MENU_WORDS.copyText,
      "—",
      MESSAGE_MENU_WORDS.report,
    ]);
  });
});
