/** @vitest-environment jsdom */
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { arrangeChannelSidebar } from "./channel-sidebar";
import { isChannelGone, markChannelGone } from "./gone-record";
import { useGoneAfterRecheck } from "./gone-after-recheck";
import {
  directFixture,
  outsidePersonFixture,
  sharedConversationFixture,
  sharedGroupFixture,
  sharedListFixture,
} from "./shared-conversation-fixtures";
import {
  conversationMatches,
  councilSections,
  isCouncilRow,
  isOutsideRow,
  othersIn,
  outsideGroupLine,
  useAllChannels,
  useAllLatest,
  useAllLevels,
  useAllUnread,
} from "./shared-conversations";
import {
  dropGroupConversation,
  groupsIn,
  isSharedChannel,
  patchSharedConversation,
  putDirectConversation,
  putGroupConversation,
  reachNow,
  type SharedGroup,
  type SharedConversations,
} from "./shared-conversations-cache";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { CHANNEL_LIST_KEY, useChannels } from "./use-chat";
import { useChatTabCounts } from "./tab-counts";

const PRESIDENTS = sharedConversationFixture("s-presidents", {
  unread: {
    channel_id: "s-presidents",
    unread_count: 4,
    mention_count: 1,
    last_read_at: null,
    first_unread_at: null,
  },
});

const chapterReads: Record<string, unknown> = {
  "/v1/channels": [{ id: "general", name: "general", type: "PUBLIC" }],
  "/v1/channels/unread": [
    { channel_id: "general", unread_count: 2, mention_count: 1 },
  ],
  "/v1/channels/latest": [{ channel_id: "general", content: "hi" }],
  "/v1/channels/notification-preferences": [
    { channel_id: "general", level: "all" },
  ],
};

type Shared = SharedConversations | "down" | Promise<SharedConversations>;

/** The API: the chapter's reads, and a shared list each test sets. */
function setup(first: Shared, down: string[] = []) {
  const server = { shared: first, reads: [] as string[] };
  const client = {
    GET: vi.fn(async (path: string) => {
      server.reads.push(path);
      if (path === "/v1/shared-conversations") {
        const shared = await server.shared;
        return shared === "down"
          ? { error: { message: "down" } }
          : { data: shared };
      }
      if (down.includes(path)) return { error: { message: "down" } };
      return { data: chapterReads[path] };
    }),
  };
  const queryClient = createTestQueryClient();
  const wrapper = createHookWrapper({
    client,
    queryClient,
    chapterId: "chapter-1",
  });
  return { server, queryClient, wrapper };
}

const idsOf = (rows: unknown) =>
  (rows as { id?: string; channel_id?: string }[] | undefined)?.map(
    (row) => row.id ?? row.channel_id,
  );

describe("the reads for every conversation", () => {
  it("puts what is between chapters after the chapter's own, in each", async () => {
    const { wrapper } = setup(sharedListFixture([PRESIDENTS]));
    const { result } = renderHook(
      () => [useAllChannels(), useAllUnread(), useAllLevels()],
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current.map((read) => idsOf(read.data))).toEqual([
        ["general", "s-presidents"],
        ["general", "s-presidents"],
        ["general", "s-presidents"],
      ]),
    );
  });

  it("has one with someone at another chapter, as a direct row named for them", async () => {
    const { wrapper } = setup(
      sharedListFixture([PRESIDENTS], {
        direct: [
          directFixture("d-kai", {
            latest: {
              channel_id: "d-kai",
              message_id: "m1",
              sender_id: "kai",
              sender_name: "Kai Reyes",
              author_name: null,
              from_chapter_id: "delta",
              content: "hello",
              kind: "text",
              payload: null,
              attachment_count: 0,
              created_at: "2026-12-29T10:00:00.000Z",
              forwarded_from: null,
              has_gif: false,
              read_status: null,
            },
          }),
        ],
      }),
    );
    const { result } = renderHook(
      () => [useAllChannels(), useAllUnread(), useAllLatest(), useAllLevels()],
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current.map((read) => idsOf(read.data))).toEqual([
        ["general", "d-kai", "s-presidents"],
        ["general", "d-kai", "s-presidents"],
        ["general", "d-kai"],
        ["general", "d-kai", "s-presidents"],
      ]),
    );
    const [, kai, presidents] = result.current[0]!.data as object[];
    expect(kai).toMatchObject({ name: "Kai Reyes", member_ids: ["kai"] });
    expect([isOutsideRow(kai!), isCouncilRow(kai!)]).toEqual([true, false]);
    expect([isOutsideRow(presidents!), isCouncilRow(presidents!)]).toEqual([
      false,
      true,
    ]);
  });

  it("takes a list from an API that has none of those yet", async () => {
    const older: Partial<SharedConversations> = sharedListFixture([PRESIDENTS]);
    delete older.direct;
    const { wrapper } = setup(older as SharedConversations);
    const { result } = renderHook(() => useAllChannels(), { wrapper });
    await waitFor(() =>
      expect(idsOf(result.current.data)).toEqual(["general", "s-presidents"]),
    );
  });

  it("is the chapter's own array when nothing is shared", async () => {
    const { wrapper, queryClient } = setup(sharedListFixture([]));
    const { result } = renderHook(() => useAllChannels(), { wrapper });
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(result.current.data).toBe(
      queryClient.getQueryData(CHANNEL_LIST_KEY),
    );
  });

  it("asks for it after the chapter's own channels, and shows those at once", async () => {
    let answer!: (list: SharedConversations) => void;
    const { wrapper, server } = setup(
      new Promise<SharedConversations>((resolve) => (answer = resolve)),
    );
    const { result } = renderHook(() => useAllChannels(), { wrapper });
    await waitFor(() =>
      expect(idsOf(result.current.data)).toEqual(["general"]),
    );
    expect(server.reads).toEqual(["/v1/channels", "/v1/shared-conversations"]);
    expect(result.current.isPending).toBe(false);
    expect(result.current.isFetching).toBe(true);
    act(() => answer(sharedListFixture([PRESIDENTS])));
    await waitFor(() =>
      expect(idsOf(result.current.data)).toEqual(["general", "s-presidents"]),
    );
  });

  it("is coming, without a gap, until both lists have answered or one has failed", async () => {
    for (const shared of [sharedListFixture([PRESIDENTS]), "down"] as const) {
      const { wrapper } = setup(shared);
      const seen: boolean[] = [];
      const { result } = renderHook(
        () => {
          const all = useAllChannels();
          seen.push(all.coming);
          return all;
        },
        { wrapper },
      );
      await waitFor(() => expect(result.current.isFetching).toBe(false));
      expect(seen.lastIndexOf(true)).toBeLessThan(seen.indexOf(false));
      expect(result.current.coming).toBe(false);
    }
  });

  it("waits for whoever draws the chapter's channels to ask for them", async () => {
    const { wrapper, server } = setup(sharedListFixture([PRESIDENTS]));
    const drawn = renderHook(() => useAllUnread(), { wrapper });
    await waitFor(() => expect(drawn.result.current.isPending).toBe(false));
    expect(server.reads).toEqual(["/v1/channels/unread"]);

    renderHook(() => useChannels(), { wrapper });
    await waitFor(() =>
      expect(idsOf(drawn.result.current.data)).toEqual([
        "general",
        "s-presidents",
      ]),
    );
  });

  it("leaves the chapter's counts and previews as they are when it fails", async () => {
    const { wrapper } = setup("down");
    const { result } = renderHook(
      () => ({
        channels: useAllChannels(),
        unread: useAllUnread(),
        latest: useAllLatest(),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.channels.isError).toBe(true));
    expect(idsOf(result.current.channels.data)).toEqual(["general"]);
    expect(result.current.unread).toMatchObject({ isError: false });
    expect(idsOf(result.current.unread.data)).toEqual(["general"]);
    expect(result.current.latest).toMatchObject({ isError: false });
  });

  it("is still read when the chapter's channels fail", async () => {
    const { wrapper, server } = setup(sharedListFixture([PRESIDENTS]), [
      "/v1/channels",
    ]);
    const { result } = renderHook(() => useAllChannels(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() =>
      expect(server.reads).toContain("/v1/shared-conversations"),
    );
  });

  it("names a preview's sender from the server's own word for them", async () => {
    const { wrapper } = setup(
      sharedListFixture([
        sharedConversationFixture("s1", {
          latest: {
            channel_id: "s1",
            message_id: "m1",
            sender_id: "outsider",
            sender_name: "Kai Brooks",
            author_name: null,
            from_chapter_id: "delta",
            content: "hello",
            kind: "text",
            payload: null,
            attachment_count: 0,
            created_at: "2026-12-29T10:00:00.000Z",
            forwarded_from: null,
            has_gif: false,
            read_status: null,
          },
        }),
        // Nothing said there yet.
        PRESIDENTS,
      ]),
    );
    const { result } = renderHook(() => [useAllLatest(), useAllChannels()], {
      wrapper,
    });
    await waitFor(() => expect(result.current[0]?.data).toHaveLength(2));
    expect(result.current[0]?.data?.[1]).toMatchObject({
      channel_id: "s1",
      author_name: "Kai Brooks",
    });
  });

  it("counts a mention between chapters on Chat, and not plain messages", async () => {
    const { wrapper } = setup(sharedListFixture([PRESIDENTS]));
    const { result } = renderHook(() => useChatTabCounts(), { wrapper });
    await waitFor(() =>
      expect(result.current).toEqual({ pings: 2, conversations: 0 }),
    );
  });
});

describe("opening a conversation between chapters by its id", () => {
  const holds = (rows: unknown[], id: string) =>
    (rows as { id: string }[]).some((row) => row.id === id);

  it("says it is gone only once both lists have answered without it", async () => {
    let answer!: (list: SharedConversations) => void;
    const { wrapper, server } = setup(
      new Promise<SharedConversations>((resolve) => (answer = resolve)),
    );
    const { result } = renderHook(
      () => useGoneAfterRecheck("s-presidents", useAllChannels(), holds),
      { wrapper },
    );
    await waitFor(() =>
      expect(server.reads).toContain("/v1/shared-conversations"),
    );
    expect(result.current).toBe(false);
    server.shared = sharedListFixture([]);
    await act(async () => answer(sharedListFixture([])));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("never says so over a list that failed", async () => {
    const { wrapper } = setup("down");
    const { result } = renderHook(
      () => {
        const read = useAllChannels();
        return { read, gone: useGoneAfterRecheck("s-presidents", read, holds) };
      },
      { wrapper },
    );
    await waitFor(() => expect(result.current.read.isError).toBe(true));
    expect(result.current.gone).toBe(false);
  });

  it("takes read stamps again once its job is given back", async () => {
    markChannelGone("s-presidents");
    const { wrapper } = setup(sharedListFixture([PRESIDENTS]));
    renderHook(() => useAllChannels(), { wrapper });
    await waitFor(() => expect(isChannelGone("s-presidents")).toBe(false));
  });
});

describe("the cached list", () => {
  const read = (client: ReturnType<typeof createTestQueryClient>) =>
    client.getQueryData<SharedConversations>(SHARED_CONVERSATIONS_KEY)!;

  it("finds and changes a direct conversation by its id", () => {
    const client = createTestQueryClient();
    client.setQueryData(
      SHARED_CONVERSATIONS_KEY,
      sharedListFixture([PRESIDENTS], { direct: [directFixture("d-kai")] }),
    );
    expect(isSharedChannel(client, "d-kai")).toBe(true);
    patchSharedConversation(client, "d-kai", (row) => ({
      ...row,
      unread: { ...row.unread, unread_count: 3 },
    }));
    expect(read(client).direct[0]?.unread.unread_count).toBe(3);
    expect(read(client).councils[0]?.channels[0]).toBe(PRESIDENTS);
  });

  it("takes one just started first, and once", () => {
    const client = createTestQueryClient();
    putDirectConversation(client, directFixture("d-new"));
    expect(read(client)).toBeUndefined();
    client.setQueryData(
      SHARED_CONVERSATIONS_KEY,
      sharedListFixture([], { direct: [directFixture("d-kai")] }),
    );
    putDirectConversation(client, directFixture("d-new"));
    putDirectConversation(client, directFixture("d-new", { texts_left: 2 }));
    expect(
      read(client).direct.map(({ id, texts_left }) => [id, texts_left]),
    ).toEqual([
      ["d-new", 2],
      ["d-kai", null],
    ]);
  });

  it("holds a group as it does the rest: found, changed, put and left", () => {
    const client = createTestQueryClient();
    client.setQueryData(
      SHARED_CONVERSATIONS_KEY,
      sharedListFixture([PRESIDENTS], { groups: [sharedGroupFixture("g-1")] }),
    );
    expect(isSharedChannel(client, "g-1")).toBe(true);
    patchSharedConversation(client, "g-1", (row) => ({
      ...row,
      unread: { ...row.unread, unread_count: 3 },
    }));
    expect(read(client).groups[0]?.unread.unread_count).toBe(3);
    putGroupConversation(client, sharedGroupFixture("g-2"));
    putGroupConversation(client, sharedGroupFixture("g-1", { texts_left: 0 }));
    const groups = () =>
      read(client).groups.map(({ id, texts_left }) => [id, texts_left]);
    expect(groups()).toEqual([
      ["g-2", null],
      ["g-1", 0],
    ]);
    dropGroupConversation(client, "g-1");
    dropGroupConversation(client, "elsewhere");
    expect(groups()).toEqual([["g-2", null]]);
    expect(read(client).councils[0]?.channels[0]).toBe(PRESIDENTS);
  });

  it("reads an answer from before groups as none", () => {
    const older = {
      ...sharedListFixture([PRESIDENTS]),
      groups: undefined,
    };
    const client = createTestQueryClient();
    client.setQueryData(SHARED_CONVERSATIONS_KEY, older);
    expect(groupsIn(read(client))).toEqual([]);
    expect(isSharedChannel(client, PRESIDENTS.id)).toBe(true);
    putGroupConversation(client, sharedGroupFixture("g-1"));
    expect(isSharedChannel(client, "g-1")).toBe(true);
  });

  it("is no way to write to someone in it", () => {
    const list = sharedListFixture([], { groups: [sharedGroupFixture("g-1")] });
    expect(
      reachNow({ ...outsidePersonFixture(), reach: "none" }, list),
    ).toEqual({ to: "nobody" });
    expect(reachNow(outsidePersonFixture(), list)).toEqual({
      to: "new",
      reach: "open",
    });
  });
});

describe("a group's row", () => {
  const row = (over: Partial<SharedGroup> = {}) => ({
    ...sharedGroupFixture("g-1", over),
    name: over.name ?? "",
    member_ids: ["kai", "reid"],
    display_order: 0,
  });

  it("stands beside the chapter's own, by the names of who is in it", async () => {
    const group = sharedGroupFixture("g-1");
    const { wrapper } = setup(sharedListFixture([], { groups: [group] }));
    const { result } = renderHook(() => useAllChannels(), { wrapper });
    await waitFor(() => expect(result.current.data).toContainEqual(row()));
  });

  it("says how many are in it with the member, and of how many chapters", () => {
    expect(outsideGroupLine(row())).toBe("3 people, 2 chapters");
    const [own, delta] = row().chapters;
    const council = { ...delta!, id: "ifc", kind: "council" as const };
    expect(outsideGroupLine(row({ chapters: [own!, council] }))).toBe(
      "3 people",
    );
    expect(
      outsideGroupLine(row({ people: [], chapters: [own!], closed: "gone" })),
    ).toBe("1 person");
  });

  it("is found by its name or anyone's in it", () => {
    const named = row({ name: "Rush week" });
    for (const [search, found] of [
      ["rush", true],
      ["reid", true],
      ["zed", false],
    ] as const) {
      expect(conversationMatches(named, "Rush week", search)).toBe(found);
    }
    expect(
      conversationMatches({ id: "c", type: "GROUP_DM" }, "Sam, Devin", "reid"),
    ).toBe(false);
  });

  it("holds each by the chapter they are in it for", () => {
    expect(othersIn(row(), "me", {})).toEqual([
      { key: "kai:delta", name: "Kai Reyes" },
      { key: "reid", name: "Reid Miller" },
    ]);
    const own = { type: "GROUP_DM", member_ids: ["me", "sam"] };
    expect(othersIn(own, "me", {})).toEqual([{ key: "sam", name: null }]);
    expect(othersIn(own, null, {})).toEqual([]);
  });
});

describe("a stop", () => {
  it("is asked about every minute while it holds, and not after", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { wrapper, server } = setup(
        sharedListFixture([PRESIDENTS], { stopped: { until: null } }),
      );
      const asked = () =>
        server.reads.filter((path) => path === "/v1/shared-conversations")
          .length;
      renderHook(() => useAllChannels(), { wrapper });
      await waitFor(() => expect(asked()).toBe(1));
      server.shared = sharedListFixture([PRESIDENTS]);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(asked()).toBe(2);
      await act(() => vi.advanceTimersByTimeAsync(180_000));
      expect(asked()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a mute that ends", () => {
  it("reads the shared list again, which carries it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { wrapper, queryClient } = setup(
        sharedListFixture([
          sharedConversationFixture("s1", {
            notification: {
              channel_id: "s1",
              level: "off",
              muted_until: new Date(Date.now() + 30_000).toISOString(),
            },
          }),
        ]),
      );
      renderHook(() => useAllLevels(), { wrapper });
      const count = () =>
        queryClient.getQueryState(SHARED_CONVERSATIONS_KEY)?.dataUpdateCount;
      await waitFor(() => expect(count()).toBe(1));
      await act(() => vi.advanceTimersByTimeAsync(31_500));
      expect(count()).toBeGreaterThan(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a council's section in Chat", () => {
  const list = sharedListFixture([
    sharedConversationFixture("s-ann", {
      type: "COUNCIL_ANNOUNCEMENTS",
      job: null,
      name: "Announcements",
      officers: 34,
    }),
    sharedConversationFixture("s-treasurers", {
      job: "Treasurer",
      name: "Treasurers",
      officers: 1,
    }),
    PRESIDENTS,
  ]);

  it("is named for the council in a chapter, and for the chapters in the council", () => {
    expect(councilSections(list, false).map((each) => each.label)).toEqual([
      "State IFC",
    ]);
    expect(councilSections(list, true).map((each) => each.label)).toEqual([
      "With the chapters",
    ]);
    expect(councilSections(undefined, false)).toEqual([]);
  });

  it("keeps the server's order through the sidebar's own sort", () => {
    const { sections } = arrangeChannelSidebar({
      sections: councilSections(list, false),
      pinnedIds: new Set(),
      collapsed: new Set(),
      filters: { unreadOnly: false, hideMuted: false },
      activeChannelId: null,
      titleOf: (channel) => channel.name,
      unreadByChannelId: undefined,
      mutedChannelIds: undefined,
    });
    expect(sections[0]?.rows.map((row) => row.name)).toEqual([
      "Announcements",
      "Treasurers",
      "Presidents",
    ]);
  });
});

/**
 * A list of every conversation offers other chapters' people whatever the
 * chapter's own list feeds. A new reader belongs here only if it works on a
 * conversation the member already has open or is told about, never if it
 * offers places to send, attach, post or decide something.
 */
describe("who reads every conversation at once", () => {
  const PACKAGES = join(dirname(fileURLToPath(import.meta.url)), "../../..");
  const ALLOWED = [
    "packages/hooks/src/channel-notification-level.ts",
    "packages/hooks/src/channel-row-menu.ts",
    "packages/hooks/src/conversation-read-cursor.ts",
    "packages/hooks/src/not-sent-notice.ts",
    "packages/hooks/src/other-chapters-view.ts",
    "packages/hooks/src/shared-conversations.ts",
    "packages/hooks/src/tab-counts.ts",
    "packages/hooks/src/use-away-card.ts",
    "packages/hooks/src/use-changed-conversations.ts",
    "packages/hooks/src/use-channel-jump.ts",
    "packages/hooks/src/use-conversation-search.ts",
  ];
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sources(path);
      return /\.tsx?$/.test(name) && !/(\.spec|-fixtures)\.tsx?$/.test(name)
        ? [path]
        : [];
    });

  it("is only what is named here", () => {
    const readers = sources(join(PACKAGES, "packages/hooks/src"))
      .filter((path) =>
        /\buseAll(Channels|Unread|Latest|Levels)\b/.test(
          readFileSync(path, "utf8"),
        ),
      )
      .map((path) => relative(PACKAGES, path))
      .sort();
    expect(readers).toEqual(ALLOWED);
  });
});
