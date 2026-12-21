import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Chat home's two cards on the phone (#7872): "While you were away" lists
 * the channels with something new since the member was last here, a mention
 * first, and "Up next" shows the next event and the nearest owed task. Both
 * draw nothing when there is nothing to show.
 */
const data = vi.hoisted(() => ({
  stretch: null as null | {
    key: string;
    since: number;
    ids: ReadonlySet<string> | null;
    closed: boolean;
  },
  freeze: vi.fn(),
  end: vi.fn(),
  close: vi.fn(),
  channels: [] as { id: string; name: string; type: string }[],
  unread: [] as {
    channel_id: string;
    unread_count: number;
    mention_count: number;
  }[],
  latest: [] as {
    channel_id: string;
    created_at: string;
    body: string;
    author_id: string;
  }[],
  events: [] as unknown[],
  tasks: [] as unknown[],
  now: new Date("2026-12-14T15:00:00Z"),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("expo-router", () => ({ useIsFocused: () => true }));
vi.mock("@/lib/tenant-kind", () => ({ useServesChapterFeatures: () => true }));
vi.mock("@/lib/chat/use-chat-away", () => ({
  useChatAway: () => ({
    stretch: data.stretch,
    freeze: data.freeze,
    end: data.end,
    close: data.close,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
  useActiveChapterId: () => "chapter-1",
  useChannels: () => ({ data: data.channels }),
  useChannelUnreadCounts: () => ({ data: data.unread }),
  useChannelNotificationPreferences: () => ({ data: [] }),
  useChannelLatestMessages: () => ({ data: data.latest }),
  useMemberDisplayNames: () => ({ nameFor: () => null }),
  useEvents: () => ({ data: data.events }),
  useOwnOpenTasks: () => ({ data: data.tasks }),
  useNowDate: () => data.now,
}));

import { AwayCard, HOME_CARD_WORDS, UpNext } from "./home-cards";

let renderer: ReactTestRenderer | null = null;

function draw(node: React.ReactElement): ReactTestRenderer {
  act(() => {
    renderer = create(node);
  });
  return renderer!;
}

function words(tree: ReactTestRenderer): string {
  return tree.root
    .findAll((node) => typeof node.props.children === "string")
    .map((node) => node.props.children as string)
    .join("|");
}

beforeEach(() => {
  data.stretch = null;
  data.channels = [];
  data.unread = [];
  data.latest = [];
  data.events = [];
  data.tasks = [];
  data.freeze.mockClear();
  data.end.mockClear();
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe("While you were away (#7872)", () => {
  const since = Date.parse("2026-12-14T09:00:00Z");

  function away() {
    data.stretch = { key: "me.chapter-1", since, ids: null, closed: false };
    data.channels = [
      { id: "c-quiet", name: "quiet", type: "text" },
      { id: "c-general", name: "general", type: "text" },
      { id: "c-mention", name: "house", type: "text" },
    ];
    data.unread = [
      { channel_id: "c-general", unread_count: 4, mention_count: 0 },
      { channel_id: "c-mention", unread_count: 1, mention_count: 2 },
    ];
    data.latest = [
      {
        channel_id: "c-general",
        created_at: "2026-12-14T12:00:00Z",
        body: "see you there",
        author_id: "a",
      },
      {
        channel_id: "c-mention",
        created_at: "2026-12-14T11:00:00Z",
        body: "can you cover",
        author_id: "b",
      },
    ];
  }

  it("lists the unread channels since the member left, a mention first", () => {
    away();
    const opened: string[] = [];
    const tree = draw(<AwayCard onOpen={(id) => opened.push(id)} />);
    const said = words(tree);
    expect(said).toContain(HOME_CARD_WORDS.away);
    expect(said.indexOf("house")).toBeLessThan(said.indexOf("general"));
    expect(said).not.toContain("quiet");
    expect(data.freeze).toHaveBeenCalledWith(["c-mention", "c-general"]);
  });

  it("draws nothing without a stretch away", () => {
    const tree = draw(<AwayCard onOpen={() => undefined} />);
    expect(tree.toJSON()).toBeNull();
  });

  it("ends the stretch once nothing is left to read", () => {
    away();
    data.unread = [];
    const tree = draw(<AwayCard onOpen={() => undefined} />);
    expect(tree.toJSON()).toBeNull();
    expect(data.end).toHaveBeenCalled();
  });
});

describe("Up next (#7872)", () => {
  it("draws nothing with no event and no task", () => {
    const tree = draw(<UpNext onOpenPath={() => undefined} />);
    expect(tree.toJSON()).toBeNull();
  });

  it("shows the next event and opens its page", () => {
    data.events = [
      {
        id: "e-1",
        name: "Chapter meeting",
        start_time: "2026-12-14T23:00:00Z",
        end_time: "2026-12-15T00:00:00Z",
        location: "Library",
        all_day: false,
      },
    ];
    const opened: string[] = [];
    const tree = draw(<UpNext onOpenPath={(path) => opened.push(path)} />);
    expect(words(tree)).toContain(HOME_CARD_WORDS.upNext);
    expect(words(tree)).toContain("Chapter meeting");
    const row = tree.root.find(
      (node) =>
        typeof node.props.onOpen === "function" &&
        node.props.title === "Chapter meeting",
    );
    act(() => row.props.onOpen());
    expect(opened).toEqual([expect.stringContaining("e-1")]);
  });
});
