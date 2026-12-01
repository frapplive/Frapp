/** @vitest-environment jsdom */
import { act } from "react";
import { create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Chat tab's mark (#6469): a mention count, else a dot for anything
 * unread in a channel the member hasn't muted, over the counts the rows draw.
 */

const state = vi.hoisted(() => ({
  channels: [] as unknown[],
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[] | undefined,
  prefs: [] as { channel_id: string; level: string }[],
  threads: new Map<string, { unread_count: number }[]>(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChannels: () => ({ data: state.channels }),
  useChannelNotificationPreferences: () => ({
    data: state.prefs,
    isError: false,
  }),
}));
vi.mock("@/lib/chat/unread-first-paint", () => ({
  useShownUnreadCounts: () => ({ data: state.unread, isError: false }),
}));
vi.mock("@/components/chat/channel-thread-rows", () => ({
  useChannelThreads: () => ({ byChannel: state.threads }),
}));

import {
  channelUnreadMarkSpoken,
  useChannelUnreadMark,
  type ChannelUnreadMark,
} from "./unread-channels";

const general = { id: "c-general", name: "general", type: "PUBLIC" };
const social = { id: "c-social", name: "social", type: "PUBLIC" };
const dmAlice = { id: "c-dm-alice", name: "dm-a", type: "DM" };

function mark(): ChannelUnreadMark | undefined {
  let seen: ChannelUnreadMark | undefined;
  function Probe() {
    seen = useChannelUnreadMark();
    return null;
  }
  act(() => {
    create(<Probe />);
  });
  return seen;
}

const row = (channel_id: string, unread_count: number, mention_count = 0) => ({
  channel_id,
  unread_count,
  mention_count,
});

beforeEach(() => {
  state.channels = [general, social, dmAlice];
  state.unread = [];
  state.prefs = [];
  state.threads = new Map();
});

describe("useChannelUnreadMark", () => {
  it("is nothing with nothing unread, and while the counts are unknown", () => {
    expect(mark()).toBeNull();
    state.unread = undefined;
    expect(mark()).toBeNull();
  });

  it("is a dot when a channel has unread messages", () => {
    state.unread = [row(general.id, 3)];
    expect(mark()).toEqual({ kind: "unread" });
  });

  it("leaves DMs to the Messages tab", () => {
    state.unread = [row(dmAlice.id, 4, 1)];
    expect(mark()).toBeNull();
  });

  it("is quiet for a muted channel's plain unread", () => {
    state.unread = [row(general.id, 3)];
    state.prefs = [{ channel_id: general.id, level: "off" }];
    expect(mark()).toBeNull();
  });

  it("counts mentions across channels, a muted channel's included", () => {
    state.unread = [row(general.id, 5, 2), row(social.id, 1, 1)];
    state.prefs = [{ channel_id: social.id, level: "off" }];
    expect(mark()).toEqual({ kind: "mentions", count: 3 });
  });

  // #5277: thread replies never count toward the channel's own unread.
  it("is a dot for new thread replies in an unmuted channel only", () => {
    state.threads = new Map([[general.id, [{ unread_count: 2 }]]]);
    expect(mark()).toEqual({ kind: "unread" });
    state.prefs = [{ channel_id: general.id, level: "off" }];
    expect(mark()).toBeNull();
  });
});

describe("channelUnreadMarkSpoken", () => {
  it("names the mark, singular for one mention, and nothing without one", () => {
    expect(channelUnreadMarkSpoken(null)).toBeNull();
    expect(channelUnreadMarkSpoken({ kind: "unread" })).toBe("unread messages");
    expect(channelUnreadMarkSpoken({ kind: "mentions", count: 1 })).toBe(
      "1 mention",
    );
    expect(channelUnreadMarkSpoken({ kind: "mentions", count: 2 })).toBe(
      "2 mentions",
    );
  });
});
