/** @vitest-environment jsdom */
import { act } from "react";
import { create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The tab bar's two chat marks, from one pass over the counts the rows draw:
 * Messages' count of conversations with anything unread (#5310), and Chat's
 * mention count or unread dot over the channels (#6469).
 */

const state = vi.hoisted(() => ({
  channels: [] as unknown[],
  unread: [] as
    | { channel_id: string; unread_count: number; mention_count: number }[]
    | undefined,
  prefs: [] as { channel_id: string; level: string }[] | undefined,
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
vi.mock("@/lib/chat/unread-first-paint", async () => {
  const hooks =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    useShownUnreadCounts: () => ({ data: state.unread, isError: false }),
    // The levels as the overlay gives them: `undefined` while none are known.
    useShownMuteLevels: () => {
      const mutedIds = hooks.unreadStylingMutedIds(state.prefs);
      return {
        mutedIds,
        quiets: (id: string) => hooks.quietsPlainUnread(mutedIds, id),
      };
    },
  };
});
vi.mock("@/components/chat/channel-thread-rows", () => ({
  useChannelThreads: () => ({ byChannel: state.threads }),
}));

import {
  channelUnreadMarkSpoken,
  unreadConversationsSpoken,
  useTabUnread,
  type TabUnread,
} from "./tab-unread";

const general = { id: "c-general", name: "general", type: "PUBLIC" };
const social = { id: "c-social", name: "social", type: "PUBLIC" };
const dmAlice = { id: "c-dm-alice", name: "dm-a", type: "DM" };
const dmBobHidden = { id: "c-dm-bob", name: "dm-b", type: "DM", hidden: true };
const group = { id: "c-group", name: "group", type: "GROUP_DM" };

function marks(): TabUnread {
  let seen!: TabUnread;
  function Probe() {
    seen = useTabUnread();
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
const muted = (channel_id: string) => ({ channel_id, level: "off" });

beforeEach(() => {
  state.channels = [general, social, dmAlice, dmBobHidden, group];
  state.unread = [];
  state.prefs = [];
  state.threads = new Map();
});

describe("useTabUnread: Messages", () => {
  it("is zero with nothing unread", () => {
    expect(marks().conversations).toBe(0);
  });

  it("counts conversations with anything unread, not messages, and not channels", () => {
    state.unread = [
      row(dmAlice.id, 4),
      row(group.id, 1),
      // A channel's unread belongs to Chat's tab.
      row(general.id, 9, 2),
    ];
    expect(marks().conversations).toBe(2);
  });

  it("counts a muted DM", () => {
    state.unread = [row(dmAlice.id, 1)];
    state.prefs = [muted(dmAlice.id)];
    expect(marks().conversations).toBe(1);
  });

  it("counts nothing for a hidden conversation", () => {
    state.unread = [row(dmBobHidden.id, 3)];
    expect(marks().conversations).toBe(0);
  });

  // #5277: thread replies never count toward the conversation's own unread.
  it("counts a group DM whose thread has new replies", () => {
    state.threads = new Map([[group.id, [{ unread_count: 2 }]]]);
    expect(marks().conversations).toBe(1);
  });
});

describe("useTabUnread: Chat", () => {
  it("is nothing with nothing unread, and while the counts are unknown", () => {
    expect(marks().channels).toBeNull();
    state.unread = undefined;
    expect(marks().channels).toBeNull();
  });

  it("is a dot when a channel has unread messages", () => {
    state.unread = [row(general.id, 3)];
    expect(marks().channels).toEqual({ kind: "unread" });
  });

  it("leaves DMs to Messages", () => {
    state.unread = [row(dmAlice.id, 4, 1)];
    state.threads = new Map([[group.id, [{ unread_count: 2 }]]]);
    expect(marks().channels).toBeNull();
  });

  it("is quiet for a muted channel's plain unread, as its row is", () => {
    state.unread = [row(general.id, 3)];
    state.prefs = [muted(general.id)];
    expect(marks().channels).toBeNull();
  });

  it("counts mentions across channels, a muted channel's included", () => {
    state.unread = [row(general.id, 5, 2), row(social.id, 1, 1)];
    state.prefs = [muted(social.id)];
    expect(marks().channels).toEqual({ kind: "mentions", count: 3 });
  });

  // #6471: a cold start paints the saved counts before the levels answer.
  it("is quiet for plain unread while no levels are known, but counts mentions", () => {
    state.prefs = undefined;
    state.unread = [row(general.id, 3)];
    expect(marks().channels).toBeNull();
    state.unread = [row(general.id, 3), row(social.id, 2, 1)];
    expect(marks().channels).toEqual({ kind: "mentions", count: 1 });
  });

  // #5277: thread replies never count toward the channel's own unread, and a
  // followed thread's row draws unread under a muted channel too.
  it("is a dot for new replies in a followed thread, muted channel or not", () => {
    state.threads = new Map([[general.id, [{ unread_count: 2 }]]]);
    expect(marks().channels).toEqual({ kind: "unread" });
    state.prefs = [muted(general.id)];
    expect(marks().channels).toEqual({ kind: "unread" });
  });

  // The threads are their own read: their rows draw unread before the counts
  // land, so the tab does too.
  it("lights the dot for thread replies while the counts are unknown", () => {
    state.unread = undefined;
    state.threads = new Map([[general.id, [{ unread_count: 1 }]]]);
    expect(marks().channels).toEqual({ kind: "unread" });
  });
});

describe("spoken marks", () => {
  it("says Messages' count, singular for one, and nothing at zero", () => {
    expect(unreadConversationsSpoken(0)).toBeNull();
    expect(unreadConversationsSpoken(1)).toBe("1 unread conversation");
    expect(unreadConversationsSpoken(2)).toBe("2 unread conversations");
  });

  it("names Chat's mark, singular for one mention, and nothing without one", () => {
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
