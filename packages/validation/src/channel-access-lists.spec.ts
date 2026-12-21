import { describe, expect, it } from "vitest";
import {
  CHANNEL_ACCESS_ENTRY_KINDS,
  CHANNEL_ACCESS_ENTRY_PATTERN,
  CHANNEL_LIST_ENTRY_KINDS,
  CHANNEL_LIST_ENTRY_PATTERN,
  channelListEntry,
  parseChannelAccessEntry,
  parseChannelListEntry,
} from "./channel-access-lists";

const ID = "11111111-1111-4111-8111-111111111111";

describe("channel-access-lists", () => {
  it("keeps CHANNEL_ACCESS_ENTRY_* limited to tier, role and group", () => {
    expect(CHANNEL_ACCESS_ENTRY_KINDS).toEqual(["tier", "role", "group"]);
    expect(CHANNEL_ACCESS_ENTRY_PATTERN.test(`role:${ID}`)).toBe(true);
    expect(CHANNEL_ACCESS_ENTRY_PATTERN.test(`user:${ID}`)).toBe(false);
    expect(parseChannelAccessEntry(`user:${ID}`)).toBeNull();
  });

  it("accepts user:<uuid> in CHANNEL_LIST_ENTRY_* for channel lists only", () => {
    expect(CHANNEL_LIST_ENTRY_KINDS).toEqual(["tier", "role", "group", "user"]);
    const entry = channelListEntry("user", ID.toUpperCase());
    expect(entry).toBe(`user:${ID}`);
    expect(CHANNEL_LIST_ENTRY_PATTERN.test(entry)).toBe(true);
    expect(parseChannelListEntry(entry)).toEqual({ kind: "user", id: ID });
    expect(parseChannelListEntry(`tier:${ID}`)).toEqual({
      kind: "tier",
      id: ID,
    });
    expect(parseChannelListEntry(`role:${ID}`)).toEqual({
      kind: "role",
      id: ID,
    });
    expect(parseChannelListEntry(`group:${ID}`)).toEqual({
      kind: "group",
      id: ID,
    });
    expect(parseChannelListEntry(`user:not-a-uuid`)).toBeNull();
    expect(parseChannelListEntry(`unknown:${ID}`)).toBeNull();
  });
});
