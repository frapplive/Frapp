import { describe, expect, it } from "vitest";
import {
  BIRTHDAY_POSTS_OFF,
  announcementsChannelOf,
  birthdayPostsPatch,
  birthdayPostsView,
  reportItemActions,
} from "./chapter-chat-model";

describe("reportItemActions", () => {
  const words = { subject: "message from Dev", reason: "Spam" };
  const actions = (gone: boolean, auditLogEntry: boolean) =>
    reportItemActions({ gone, auditLogEntry, ...words }).map((a) => a.action);

  it("offers Remove while the message is there", () => {
    expect(actions(false, false)).toEqual(["reviewed", "dismissed", "remove"]);
  });

  it("offers Mark actioned, not Remove, once the message is gone", () => {
    expect(actions(true, false)).toEqual(["reviewed", "dismissed", "actioned"]);
    expect(actions(true, true)).toEqual(["reviewed", "dismissed", "actioned"]);
  });

  it("offers no Remove on an audit log entry", () => {
    expect(actions(false, true)).toEqual(["reviewed", "dismissed"]);
  });

  it("names each button for its report", () => {
    const [reviewed] = reportItemActions({
      gone: false,
      auditLogEntry: false,
      ...words,
    });
    expect(reviewed).toEqual({
      action: "reviewed",
      label: "Mark reviewed",
      accessibilityLabel: "Mark reviewed: report on message from Dev (Spam)",
    });
  });
});

describe("birthdayPostsView", () => {
  const general = { id: "c1", name: "general", type: "PUBLIC" };

  it("reads Off from a config with no channel", () => {
    const view = birthdayPostsView(
      { birthday_channel_id: null },
      { data: [general], isError: false },
    );
    expect(view.channelId).toBeNull();
    expect(view.paused).toBe(false);
  });

  it("says a failed channel list before anything else", () => {
    const view = birthdayPostsView(
      { birthday_channel_id: "c1" },
      { data: undefined, isError: true },
    );
    expect(view.line).toBe("Couldn't load the channels.");
  });

  it("pauses a channel that is gone from the list", () => {
    const view = birthdayPostsView(
      { birthday_channel_id: "gone" },
      { data: [general], isError: false },
    );
    expect(view.paused).toBe(true);
    expect(view.line).toMatch(/^Paused/);
  });
});

describe("birthdayPostsPatch", () => {
  it("saves Off as no channel", () => {
    expect(birthdayPostsPatch(BIRTHDAY_POSTS_OFF)).toEqual({
      birthday_channel_id: null,
    });
    expect(birthdayPostsPatch("c1")).toEqual({ birthday_channel_id: "c1" });
  });
});

describe("announcementsChannelOf", () => {
  it("finds the read-only announcements channel, not one anyone can post in", () => {
    const open = { id: "a", name: "announcements", type: "PUBLIC" };
    const readOnly = { ...open, id: "b", is_read_only: true };
    expect(announcementsChannelOf([open])).toBeUndefined();
    expect(announcementsChannelOf([open, readOnly])).toBe(readOnly);
  });
});
