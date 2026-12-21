import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NowOrNext as NowOrNextShown } from "@repo/hooks";
import { CHANNELS_HOME_WORDS } from "@repo/validation";

/**
 * Chat home's two cards on the phone (#7872): "While you were away" lists
 * the channels with something new since the member was last here, a mention
 * first, and under it is the event that is on, or the one ahead (#8304).
 * Both draw nothing when there is nothing to show.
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
  shown: null as NowOrNextShown | null,
  asked: vi.fn(),
  servesChapter: true,
  now: new Date("2026-12-14T15:00:00Z"),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("expo-router", () => ({ useIsFocused: () => true }));
vi.mock("./use-home-reads", () => ({
  useHomeReads: () => ({
    events: data.servesChapter,
    tasks: data.servesChapter,
  }),
}));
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
  useNowOrNext: (options: { enabled?: boolean }) => {
    data.asked(options);
    return data.shown;
  },
  useNowDate: () => data.now,
}));

import { AwayCard, HOME_CARD_WORDS, NowOrNext } from "./home-cards";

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
  data.shown = null;
  data.servesChapter = true;
  data.asked.mockClear();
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

describe("Now and Up next (#8304)", () => {
  const press = (tree: ReactTestRenderer, title: string) => {
    const row = tree.root.find(
      (node) =>
        typeof node.props.onOpen === "function" && node.props.title === title,
    );
    act(() => row.props.onOpen());
  };

  it("draws nothing with nothing on and nothing ahead", () => {
    const tree = draw(<NowOrNext onOpenPath={() => undefined} />);
    expect(tree.toJSON()).toBeNull();
  });

  it("shows the next event while nothing is on, and opens its page", () => {
    data.shown = {
      kind: "next",
      eventId: "e-1",
      title: "Chapter meeting",
      meta: "Today, 6:00 PM · Library",
    };
    const opened: string[] = [];
    const tree = draw(<NowOrNext onOpenPath={(path) => opened.push(path)} />);
    expect(words(tree)).toContain(CHANNELS_HOME_WORDS.upNext);
    expect(JSON.stringify(tree.toJSON())).toContain("Today, 6:00 PM · Library");
    press(tree, "Chapter meeting");
    expect(opened).toEqual([expect.stringContaining("e-1")]);
  });

  it("gives every event that is on a row, till when and then its rest", () => {
    data.shown = {
      kind: "now",
      rows: [
        {
          eventId: "e-1",
          title: "Chapter meeting",
          until: "Until 8:30 PM",
          rest: "Great Hall",
          narrowRest: "Great Hall",
        },
        {
          eventId: "e-2",
          title: "Study hours",
          until: "Until 9:00 PM",
          rest: null,
          narrowRest: null,
        },
      ],
    };
    const opened: string[] = [];
    const tree = draw(<NowOrNext onOpenPath={(path) => opened.push(path)} />);
    const said = JSON.stringify(tree.toJSON());
    expect(said).toContain(CHANNELS_HOME_WORDS.now);
    expect(said).not.toContain(CHANNELS_HOME_WORDS.upNext);
    for (const word of ["Until 8:30 PM", "Great Hall", "Until 9:00 PM"])
      expect(said).toContain(word);
    press(tree, "Study hours");
    expect(opened).toEqual([expect.stringContaining("e-2")]);
  });

  it("asks for no events in a council, which has none", () => {
    data.servesChapter = false;
    draw(<NowOrNext onOpenPath={() => undefined} />);
    expect(data.asked).toHaveBeenCalledWith({ enabled: false });
  });
});
