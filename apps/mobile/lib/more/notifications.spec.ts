import { describe, expect, it } from "vitest";
import {
  selectReadNonChatIds,
  selectUnreadNonChatCount,
} from "./notifications";

/**
 * Local-time constructors, not ISO strings with a zone: TODAY/EARLIER is a
 * local calendar split. Pinning `2026-08-17T20:00:00.000Z` made the "same
 * group" sort pass in UTC / America/New_York and fail under Asia/Tokyo,
 * because `2026-08-17T09:00:00.000Z` is yesterday evening there (#1058).
 */
function at(year: number, month: number, day: number, hour = 12): Date {
  return new Date(year, month - 1, day, hour, 0, 0, 0);
}

const iso = (date: Date) => date.toISOString();

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "n-1",
    title: "Chapter meeting",
    body: "starts in 2 hours",
    created_at: iso(at(2026, 8, 17, 18)),
    read_at: null,
    data: { target: { screen: "event" } },
    ...overrides,
  };
}

describe("selectUnreadNonChatCount", () => {
  // ChatService writes a notifications row (target.screen: "chat") for every
  // DM/group-DM/announcement message, on top of the read-receipt count
  // useChannelUnreadCounts already reflects for that channel — counting both
  // would double-count exactly those messages.
  it("excludes unread rows targeting chat", () => {
    expect(
      selectUnreadNonChatCount([
        row({ id: "a", read_at: null, data: { target: { screen: "event" } } }),
        row({ id: "b", read_at: null, data: { target: { screen: "chat" } } }),
        row({ id: "c", read_at: null, data: { target: { screen: "tasks" } } }),
      ]),
    ).toBe(2);
  });

  it("still ignores read rows regardless of target", () => {
    expect(
      selectUnreadNonChatCount([
        row({ read_at: iso(at(2026, 8, 17, 19)) }),
        row({
          read_at: iso(at(2026, 8, 17, 19)),
          data: { target: { screen: "chat" } },
        }),
      ]),
    ).toBe(0);
    expect(selectUnreadNonChatCount(undefined)).toBe(0);
  });
});

describe("selectReadNonChatIds", () => {
  it("names read rows that don't target chat, and nothing else (#4011)", () => {
    const read = iso(at(2026, 8, 17, 19));
    expect(
      selectReadNonChatIds([
        row({ id: "read-event", read_at: read }),
        row({ id: "unread-event", read_at: null }),
        row({
          id: "read-chat",
          read_at: read,
          data: { target: { screen: "chat" } },
        }),
        row({ id: "read-no-target", read_at: read, data: null }),
      ]),
    ).toEqual(new Set(["read-event", "read-no-target"]));
    expect(selectReadNonChatIds(undefined).size).toBe(0);
  });
});
