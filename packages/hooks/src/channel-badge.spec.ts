import { describe, expect, it } from "vitest";
import { unreadAnnouncement } from "./channel-badge";

describe("unreadAnnouncement", () => {
  it("names both the mention count and the unread total when there is a mention", () => {
    expect(unreadAnnouncement({ unreadCount: 5, mentionCount: 2 })).toBe(
      "2 mentions, 5 unread",
    );
  });

  it("pluralizes a single mention correctly", () => {
    expect(unreadAnnouncement({ unreadCount: 1, mentionCount: 1 })).toBe(
      "1 mention, 1 unread",
    );
  });

  it("announces a direct message distinctly from a channel", () => {
    expect(unreadAnnouncement({ unreadCount: 3, mentionCount: 0 }, true)).toBe(
      "3 unread direct messages",
    );
    expect(unreadAnnouncement({ unreadCount: 3, mentionCount: 0 }, false)).toBe(
      "3 unread messages",
    );
  });
});
