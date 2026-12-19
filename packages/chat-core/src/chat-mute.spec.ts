import { describe, expect, it } from "vitest";
import {
  CHAT_MUTE_COPY,
  canMuteSender,
  muteOfferedIn,
  namedMutes,
} from "./chat-mute";

/** Chat mutes (#6334, spec/behavior/chat/README.md § Mutes). */
describe("chat mutes", () => {
  const general = { id: "ch-1", name: "general", type: "PUBLIC" };

  it("offers Mute only to a holder, only in a channel", () => {
    expect(muteOfferedIn(true, general)).toBe(true);
    expect(muteOfferedIn(false, general)).toBe(false);
    expect(muteOfferedIn(true, { type: "GROUP_DM" })).toBe(false);
  });

  it("offers it on someone else's confirmed message only", () => {
    const message = {
      sender_id: "user-2",
      _status: "confirmed" as const,
      is_deleted: false,
    };
    expect(canMuteSender(message, "user-1", true)).toBe(true);
    expect(canMuteSender(message, "user-2", true)).toBe(false);
    expect(canMuteSender(message, "user-1", false)).toBe(false);
  });

  it("names the channel in its menu entries", () => {
    expect(CHAT_MUTE_COPY.action("general")).toBe("Mute in #general");
    expect(CHAT_MUTE_COPY.unmute("general")).toBe("Unmute in #general");
  });

  it("names a profile's mutes from the viewer's channels, leaving out ones they can't see", () => {
    expect(
      namedMutes(
        [
          { channel_id: "ch-1", reason: null },
          { channel_id: "ch-hidden", reason: null },
        ],
        [general],
      ),
    ).toEqual([{ channelId: "ch-1", channelName: "general" }]);
    expect(namedMutes(undefined, [general])).toEqual([]);
  });

  it("puts a mute on every channel first, named even before the channel list loads", () => {
    expect(
      namedMutes(
        [
          { channel_id: "ch-1", reason: null },
          { channel_id: null, reason: null },
        ],
        undefined,
      ),
    ).toEqual([{ channelId: null, channelName: null }]);
  });

  it("names where a mute reaches, with no reason", () => {
    expect(CHAT_MUTE_COPY.action(null)).toBe("Mute in all channels");
    expect(CHAT_MUTE_COPY.mutedIn(null)).toBe("Muted in all channels");
    expect(CHAT_MUTE_COPY.mutedIn("general")).toBe("Muted in #general");
  });
});
