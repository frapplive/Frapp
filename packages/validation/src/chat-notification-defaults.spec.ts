import { describe, expect, it } from "vitest";
import {
  builtInChannelDefault,
  followMySettingDescription,
  mutedUntilLabel,
  isAnnouncementChannel,
  isDirectChannel,
  type NotificationDefaultChannel,
} from "./chat-notification-defaults";

const ch = (
  name: string,
  over: Partial<NotificationDefaultChannel> = {},
): NotificationDefaultChannel => ({
  name,
  type: "PUBLIC",
  is_read_only: false,
  ...over,
});

describe("builtInChannelDefault", () => {
  it("is all for #general and the announcements channel", () => {
    expect(builtInChannelDefault(ch("general"))).toBe("all");
    expect(
      builtInChannelDefault(ch("announcements", { is_read_only: true })),
    ).toBe("all");
  });
  it("is off for #chapter-audit", () => {
    expect(builtInChannelDefault(ch("chapter-audit"))).toBe("off");
  });
  it("is all for a DM and a group DM", () => {
    expect(builtInChannelDefault(ch("dm-a-b", { type: "DM" }))).toBe("all");
    expect(builtInChannelDefault(ch("Rush", { type: "GROUP_DM" }))).toBe("all");
  });
  it("is mentions for every other channel", () => {
    expect(builtInChannelDefault(ch("random"))).toBe("mentions");
    expect(builtInChannelDefault(ch("exec", { type: "PRIVATE" }))).toBe(
      "mentions",
    );
  });
});

describe("isAnnouncementChannel", () => {
  it("matches the seeded channel, which is public and read-only", () => {
    expect(
      isAnnouncementChannel(ch("announcements", { is_read_only: true })),
    ).toBe(true);
  });
  it("does not match the exact name once anyone can post there", () => {
    expect(isAnnouncementChannel(ch("announcements"))).toBe(false);
  });
  it("does not match a group DM named announcements", () => {
    expect(
      isAnnouncementChannel(
        ch("announcements", { type: "GROUP_DM", is_read_only: false }),
      ),
    ).toBe(false);
  });
  it("matches a public read-only channel whose name contains it", () => {
    expect(
      isAnnouncementChannel(
        ch("Chapter-Announcements", { is_read_only: true }),
      ),
    ).toBe(true);
  });
  it("does not match one anyone can post in", () => {
    expect(isAnnouncementChannel(ch("intramural-announcements"))).toBe(false);
  });
  it("does not match a private or role-gated one", () => {
    expect(
      isAnnouncementChannel(
        ch("exec-announcements", { type: "PRIVATE", is_read_only: true }),
      ),
    ).toBe(false);
    expect(
      isAnnouncementChannel(
        ch("alumni-announcements", { type: "ROLE_GATED", is_read_only: true }),
      ),
    ).toBe(false);
  });
});

describe("isDirectChannel", () => {
  it("is true only for two people or a group, in one chapter or between several", () => {
    for (const type of ["DM", "GROUP_DM", "SHARED_DM", "SHARED_GROUP"]) {
      expect(isDirectChannel({ type })).toBe(true);
      expect(builtInChannelDefault(ch("shared-dm", { type }))).toBe("all");
    }
    for (const type of ["PUBLIC", "COUNCIL_JOB", "COUNCIL_ANNOUNCEMENTS"]) {
      expect(isDirectChannel({ type })).toBe(false);
    }
  });
});

describe("what Follow my setting gives (#7833)", () => {
  it("names the level following gives, even while the member's own pick is on", () => {
    expect(
      followMySettingDescription("off", "channel", {
        level: "mentions",
        fromChapterLevel: false,
      }),
    ).toBe("Only @mentions, this channel's default");
    expect(
      followMySettingDescription("off", "channel", {
        level: "all",
        fromChapterLevel: true,
      }),
    ).toBe("Every message, from Settings");
  });

  it("falls back to pointing at Settings when the server didn't say", () => {
    expect(followMySettingDescription("off", "channel")).toBe(
      "Your choice in Settings",
    );
  });
});

describe("a timed mute's end, written out (#7833)", () => {
  const now = new Date(2026, 11, 13, 12, 0);
  it("gives the time alone today, then tomorrow, then the weekday", () => {
    expect(
      mutedUntilLabel(new Date(2026, 11, 13, 15, 40).toISOString(), now),
    ).toBe("Muted until 3:40 PM");
    expect(
      mutedUntilLabel(new Date(2026, 11, 14, 9, 0).toISOString(), now),
    ).toBe("Muted until tomorrow at 9:00 AM");
    expect(
      mutedUntilLabel(new Date(2026, 11, 16, 9, 0).toISOString(), now),
    ).toBe("Muted until Wednesday at 9:00 AM");
  });
});
