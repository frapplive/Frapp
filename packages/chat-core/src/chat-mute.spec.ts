import { describe, expect, it } from "vitest";
import {
  CHAT_MUTE_COPY,
  canMuteSender,
  chatMuteNotice,
  muteOfferedIn,
  namedMutes,
} from "./chat-mute";

/** Chat mutes (#6334, spec/behavior/chat/README.md § Mutes). */
describe("chat mutes", () => {
  const general = { id: "ch-1", name: "general", type: "PUBLIC" };
  const mutes = [{ channel_id: "ch-1", reason: " Spam " }];

  it("says the member is muted in the channel they're in, with the reason", () => {
    expect(chatMuteNotice(mutes, general)).toEqual({
      title: "You're muted in #general",
      detail: "Reason: Spam",
    });
  });

  it("says nothing in another channel, or in a DM", () => {
    expect(chatMuteNotice(mutes, { ...general, id: "ch-2" })).toBeNull();
    expect(chatMuteNotice(mutes, { ...general, type: "DM" })).toBeNull();
    expect(chatMuteNotice([], general)).toBeNull();
  });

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
          { channel_id: "ch-1", reason: "Spam" },
          { channel_id: "ch-hidden", reason: null },
        ],
        [general],
      ),
    ).toEqual([{ channelId: "ch-1", channelName: "general", reason: "Spam" }]);
    expect(namedMutes(undefined, [general])).toEqual([]);
  });
});
