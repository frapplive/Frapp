import {
  Children,
  isValidElement,
  type ReactElement,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { FlatList, Keyboard, Platform, Text } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockState, ThreadRow } from "@repo/chat-core/blocks";
import { decorateThread } from "@repo/chat-core/grouping";
import type { ChatMessage } from "@repo/chat-core/types";
import { FrappClientProvider } from "@repo/hooks";
import { useReplyQuotes } from "@repo/hooks/reply-quotes";
import { rosterQueryKey } from "@repo/hooks/use-members";
import { setRecorder } from "@repo/observability/identified-posthog";
import { memberFallbackLabel, UNKNOWN_MEMBER_LABEL } from "@repo/validation";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { Layer } from "@repo/ui/phone/layer";
import { FrappUi } from "../ui/provider";
import {
  useConversationChecks,
  type ConversationChecks,
} from "./conversation-checks";
import { ConversationFrame, ConversationStage } from "./screen-channel";
import { Timeline } from "./timeline";
import { TypingRow } from "./typing-row";
import { useRowPeople } from "./row-people";

/**
 * The real timeline, its rows, its typing row, the kit's layers, the shared
 * rules and the recorder. What a phone would draw is stood in for: `phone`
 * says where each row is and which are mounted, so a screen can be made wrong.
 */

/** The window the rows are laid out in: an iPhone 17's, the header's and the composer's own. */
const WINDOW = 874;
const HEADER = 100;
const COMPOSER = 90;
const ROW = 60;
type Frame = { top: number; height: number };
const phone = {
  /** How far up the list was left, in points: 0 is at the newest. */
  scrolled: 0,
  /** Null once it has gone, and is never measured. */
  list: { top: 0, height: WINDOW } as Frame | null,
  heights: new Map<string, number>(),
  /** Rows the list keeps out of the tree, by `client_message_id`. */
  unmounted: new Set<string>(),
  /** Rows whose place the phone can't say. */
  unmeasured: new Set<string>(),
  onMeasure: () => {},
};

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    // As the phone's: a row far from what shows isn't in the tree.
    FlatList: (props: Parameters<typeof RenderingFlatList<Item>>[0]) => {
      const { renderItem } = props;
      return RenderingFlatList({
        ...props,
        renderItem: (info) =>
          phone.unmounted.has(info.item.row.message.client_message_id)
            ? null
            : renderItem?.(info),
      });
    },
  };
});
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: ME }),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./system-avatar", () => ({ systemAvatar: () => 1 }));
vi.mock("../ask/ask-in-channel", () => ({
  AskPlacement: ({ children }: { children: unknown }) => children,
  // Frapp's answer to what was asked here, in its message's own cell.
  AskTurnsUnder: ({ rowKey }: { rowKey: string }) =>
    asked.has(rowKey) ? "An answer" : null,
}));
const asked = new Set<string>();

type Item = ReturnType<typeof decorateThread<ThreadRow>>[number];

const ME = "0a000000-0000-4000-8000-000000000001";
const ANA = "2f4a1c00-0000-4000-8000-000000000002";
const BEN = "3b5d2e00-0000-4000-8000-000000000003";
const ROSTER = [
  { user_id: ME, display_name: "Sam Rivera" },
  { user_id: ANA, display_name: "Ana Lima" },
  { user_id: BEN, display_name: "Ben Osei" },
];

const NOON = Date.UTC(2026, 11, 4, 18, 0);
let written = 0;
/** Each a minute after the one before it. */
function message(
  sender: string | null,
  more: Partial<ChatMessage> = {},
): ChatMessage {
  written += 1;
  const at = new Date(NOON + written * 60_000).toISOString();
  return {
    id: `m-${written}`,
    client_message_id: `c-${written}`,
    channel_id: "ch1",
    sender_id: sender,
    author_name: null,
    kind: "text",
    content: `Words ${written}`,
    created_at: at,
    updated_at: at,
    edited_at: null,
    is_deleted: false,
    attachment_count: 0,
    reactions: {},
    _status: "confirmed",
    ...more,
  } as unknown as ChatMessage;
}

/** What the harness is asked to draw. */
interface Shown {
  messages: ChatMessage[];
  /** The rows by message, where they aren't simply its messages. */
  rows?: (messages: ChatMessage[]) => ThreadRow[];
  open: string | null;
  typing: string[];
  /** Names the rows are drawn with, over the roster's. */
  called: Record<string, string>;
  /** Names a reply's quote is drawn with, over the roster's. */
  quotedAs: Record<string, string>;
  over: ReactElement | null;
  movedIn?: Parameters<typeof Timeline>[0]["movedIn"];
  mark: Parameters<typeof Timeline>[0]["mark"];
  landing: Parameters<typeof Timeline>[0]["landing"];
}
let checks: ConversationChecks;
let show: (next: Partial<Shown>) => Promise<void>;
let tree: ReactTestRenderer | undefined;
let shown: Shown;

const NOTHING = vi.fn();
const NO_BLOCKS: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};
type People = ReturnType<typeof useRowPeople>;
/** The author the app draws, by another name for whoever is in `names`. */
const authorBy =
  (people: People, names: Record<string, string>): People["authorOf"] =>
  (each) => {
    const name = each.sender_id && names[each.sender_id];
    return { ...people.authorOf(each), ...(name ? { name } : {}) };
  };
function Conversation() {
  const [state, setState] = useState(shown);
  const { messages, called, quotedAs } = state;
  const people = useRowPeople({ channelId: "ch1", messages, viewerId: ME });
  const quotes = useReplyQuotes({
    messages,
    blockState: NO_BLOCKS,
    viewerId: ME,
    authorOf: useMemo(() => authorBy(people, quotedAs), [people, quotedAs]),
  });
  const own = useConversationChecks({
    open: state.open,
    messages,
    names: people,
  });
  useLayoutEffect(() => {
    checks = own;
    show = (next) =>
      act(async () => {
        shown = { ...shown, ...next };
        setState(shown);
      });
  }, [own]);
  const rows = decorateThread<ThreadRow>(
    state.rows?.(messages) ??
      messages
        .filter((each) => !each.is_deleted)
        .map((each) => ({ message: each, visibility: "visible" })),
  );
  if (rows.length === 0) return <Text>No messages yet</Text>;
  return (
    <Timeline
      channelId="ch1"
      name="general"
      rows={rows}
      heldCount={0}
      kit={{
        viewerId: ME,
        density: "cozy",
        ...people,
        authorOf: authorBy(people, called),
        quotes,
        nameDrawn: own.nameDrawn,
        canReact: false,
        blockState: NO_BLOCKS,
        toggleReaction: NOTHING,
        retry: NOTHING,
        discard: NOTHING,
        act: null,
        readerIds: null,
      }}
      mark={state.mark}
      onMarkRead={NOTHING}
      hasOlder={false}
      olderFillsIn={false}
      olderMayHoldCursor={false}
      isLoadingOlder={false}
      olderError={false}
      loadOlder={NOTHING}
      follow={0}
      landing={state.landing}
      keepLanding={NOTHING}
      endJump={NOTHING}
      movedIn={state.movedIn}
      typing={
        <TypingRow
          typingUsers={state.typing}
          blockState={NO_BLOCKS}
          viewerId={ME}
          onTypists={own.setTypists}
        />
      }
      inFront
      checks={own}
    />
  );
}

/** Whose row a view is, if it is one. */
const rowOf = (view: ReactElement): ChatMessage | undefined =>
  Children.toArray((view.props as { children?: React.ReactNode }).children)
    .filter(isValidElement)
    .map((each) => (each.props as { message?: ChatMessage }).message)
    .find((each) => each !== undefined);

/** Where it stands: the newest over the composer, each older one on top. */
function frameOf(id: string): Frame {
  const heightOf = (each: ThreadRow["message"]) =>
    phone.heights.get(each.client_message_id) ?? ROW;
  let bottom = WINDOW - COMPOSER + phone.scrolled;
  const items = tree!.root.findByType(FlatList).props.data as Item[];
  for (const { row } of items) {
    const height = heightOf(row.message);
    if (row.message.client_message_id === id)
      return { top: bottom - height, height };
    bottom -= height;
  }
  throw new Error(`No row ${id}`);
}
const createNodeMock = (view: ReactElement) => ({
  scrollToIndex: NOTHING,
  scrollToOffset: NOTHING,
  measureInWindow: (
    done: (x: number, top: number, width: number, height: number) => void,
  ) => {
    phone.onMeasure();
    const { testID } = view.props as { testID?: string };
    const row = rowOf(view)?.client_message_id;
    // As React Native says it of a view it can't measure.
    if (row && phone.unmeasured.has(row)) return done(0, 0, 0, 0);
    const frame =
      testID === "timeline" ? phone.list : row ? frameOf(row) : null;
    if (frame) done(0, frame.top, 402, frame.height);
  },
});

let queries: QueryClient;
let recorded: ReturnType<typeof recordRows>;
/** The conversation on the screen, laid out under its header and over its composer. */
async function draw(first: Partial<Shown> = {}, roster = ROSTER) {
  shown = {
    messages: [message(ANA), message(ANA), message(ME), message(BEN)],
    open: "ch1",
    typing: [],
    called: {},
    quotedAs: {},
    over: null,
    mark: null,
    landing: null,
    ...first,
  };
  queries = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queries.setQueryData(rosterQueryKey("chapter"), roster);
  const client = { GET: async () => ({ data: [] }) };
  const ui = (over: ReactElement | null) => (
    <FrappClientProvider
      client={client as never}
      chapterId="chapter"
      userId={ME}
    >
      <QueryClientProvider client={queries}>
        <FrappUi>
          <ConversationFrame header={null}>
            <ConversationStage foot={null}>
              <Conversation />
            </ConversationStage>
          </ConversationFrame>
          {over}
        </FrappUi>
      </QueryClientProvider>
    </FrappClientProvider>
  );
  cover = (over) => act(async () => tree!.update(ui(over)));
  await act(async () => {
    tree = create(ui(null), { createNodeMock: createNodeMock as never });
  });
  const lay = (testID: string, height: number) =>
    act(async () =>
      tree!.root
        .findAll(
          (node) =>
            node.props.testID === testID && (node.type as unknown) === "View",
        )[0]!
        .props.onLayout({ nativeEvent: { layout: { height } } }),
    );
  // The room under the header is part of what it covers.
  await lay("conversation-header", HEADER - 8);
  await lay("conversation-foot", COMPOSER);
}
let cover: (over: ReactElement | null) => Promise<void>;

const wait = (ms: number) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** What the API was told, the wait for any more of it included. */
const rowsTold = async () => {
  let rows: Awaited<ReturnType<typeof recorded.rows>> = [];
  await act(async () => {
    rows = await recorded.rows();
  });
  return rows;
};
const told = async () =>
  (await rowsTold()).map(({ name, code }) => `${name}: ${code}`);
/** Sends from the composer: the row is in the list at once. */
async function send(
  more: Partial<ChatMessage> = {},
  answer: boolean | { ok: boolean } = true,
): Promise<string> {
  let id = "";
  let answered: (what: typeof answer) => void = NOTHING;
  await act(async () => {
    void checks.send((clientMessageId) => {
      id = clientMessageId;
      return new Promise<typeof answer>((resolve) => (answered = resolve));
    });
  });
  await show({
    messages: [
      ...shown.messages,
      message(ME, { client_message_id: id, _status: "pending", ...more }),
    ],
  });
  await act(async () => answered(answer));
  return id;
}
const drag = () =>
  act(async () =>
    tree!.root.findByType(FlatList).props.onScrollBeginDrag({} as never),
  );
const scroll = () =>
  act(async () =>
    tree!.root.findByType(FlatList).props.onScroll({
      nativeEvent: { contentOffset: { x: 0, y: 0 } },
    } as never),
  );
const sheet = (passive = false) => (
  <Layer passive={passive}>
    <Text>Over it</Text>
  </Layer>
);

beforeEach(() => {
  vi.useFakeTimers({ now: NOON + 24 * 60 * 60_000 });
  written = 0;
  asked.clear();
  Object.assign(phone, {
    scrolled: 0,
    list: { top: 0, height: WINDOW },
    heights: new Map(),
    unmounted: new Set(),
    unmeasured: new Set(),
    onMeasure: () => {},
  });
  vi.mocked(Keyboard.metrics).mockReturnValue(undefined);
  recorded = recordRows();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  Platform.OS = "ios";
  setRecorder(null);
  vi.useRealTimers();
  expect(recorded.broke).not.toHaveBeenCalled();
});

describe("my message is where I can see it", () => {
  it("says it is under what shows, once for as long as the conversation is open, and nothing of whose or which", async () => {
    await draw();
    // The list was left where they were reading.
    phone.scrolled = 400;
    const id = await send();
    await wait(1_000);
    await wait(1_000);
    await send();
    const rows = await rowsTold();
    expect(rows).toMatchObject([
      {
        kind: "check",
        name: "mine-on-screen",
        outcome: "failed",
        code: "below",
      },
    ]);
    const said = JSON.stringify(rows);
    for (const secret of [id, "m-5", "ch1", ME, "Words", "Sam"]) {
      expect(said).not.toContain(secret);
    }

    // Opened again it is looked at afresh.
    await show({ open: null });
    await show({ open: "ch1" });
    await send();
    expect(await told()).toHaveLength(2);
  });

  it.each([
    ["above", "over what shows", () => (phone.scrolled = -700)],
    [
      "not-drawn",
      "in the list's rows, and not drawn",
      () => {
        phone.unmounted.add(shown.messages.at(-1)!.client_message_id);
        return show({ messages: [...shown.messages] });
      },
    ],
    [
      "not-drawn",
      "not in the list at all",
      () => show({ messages: shown.messages.slice(0, -1) }),
    ],
    [
      "below",
      "behind an iPhone's keyboard, the composer with it (#8533)",
      () =>
        vi.mocked(Keyboard.metrics).mockReturnValue({ screenY: 538 } as never),
    ],
  ])("says %s when it is %s", async (code, _where, spoil) => {
    await draw();
    await send();
    await spoil();
    expect(await told()).toEqual([`mine-on-screen: ${code}`]);
  });

  it("says a first message is missing from a conversation that still calls itself empty", async () => {
    await draw({ messages: [] });
    await act(async () => void checks.send(async () => true));
    expect(await told()).toEqual(["mine-on-screen: not-drawn"]);
  });

  it("says nothing of one that is there: words, a photo taller than the screen, or the first one", async () => {
    await draw({ messages: [] });
    await send();
    await wait(3_000);
    phone.heights.set(await send(), 2_000);
    expect(await told()).toEqual([]);
  });

  const newest = () => shown.messages.at(-1)!.client_message_id;
  /** What happens to it, and how long after it was sent. */
  const passes: [string, () => unknown, number?][] = [
    [
      "it comes into place by the second look",
      () => (phone.scrolled = 0),
      1_500,
    ],
    [
      "others wrote after it and pushed it up",
      () => {
        phone.scrolled = 0;
        const more = Array.from({ length: 14 }, () => message(ANA));
        return show({ messages: [...shown.messages, ...more] });
      },
    ],
    [
      "I sent another, which is in view",
      () => {
        phone.scrolled = 0;
        return send();
      },
      1_500,
    ],
    ["I scrolled", drag],
    ["I scrolled between the looks", drag, 1_500],
    [
      "I went to another message",
      () => show({ landing: { id: "m-1", key: 1 } }),
    ],
    ["a sheet is over the list", () => cover(sheet())],
    ["a sheet came over it between the looks", () => cover(sheet()), 1_500],
    ["a screen is over it, or I left", () => show({ open: null })],
    ["the app is behind another", () => recorded.recorder.away()],
    [
      "it was deleted",
      () =>
        show({
          messages: shown.messages.map((each) => ({
            ...each,
            is_deleted: each.client_message_id === newest(),
          })),
        }),
    ],
    ["it was discarded", () => checks.letGo()],
    ["the phone can't say where it is", () => phone.unmeasured.add(newest())],
    ["the phone can't say where the list is", () => (phone.list = null)],
    ["the list has no size", () => (phone.list = { top: 0, height: 0 })],
  ];
  it.each(passes)("says nothing when %s", async (_why, change, after = 0) => {
    await draw();
    phone.scrolled = 400;
    await send();
    await wait(after);
    await change();
    expect(await told()).toEqual([]);
  });

  it.each([
    ["the outbox refused it", false],
    ["a GIF was refused", { ok: false }],
  ])("says nothing when %s", async (_why, answer) => {
    await draw();
    await send({}, answer);
    await show({ messages: shown.messages.slice(0, -1) });
    expect(await told()).toEqual([]);
  });

  it("still says it under a toast, which covers nothing", async () => {
    await draw();
    phone.scrolled = 400;
    await send();
    await cover(sheet(true));
    expect(await told()).toEqual(["mine-on-screen: below"]);
  });

  it("says nothing with a screen reader on, whose scrolls no drag tells of", async () => {
    const { AccessibilityInfo } = await import("react-native");
    vi.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValueOnce(
      true,
    );
    await draw();
    phone.scrolled = 400;
    await send();
    expect(await told()).toEqual([]);
  });

  it("goes by no keyboard Android tells of, nor by one iOS says is at 0", async () => {
    await draw();
    vi.mocked(Keyboard.metrics).mockReturnValue({ screenY: 0 } as never);
    await send();
    await wait(3_000);
    Platform.OS = "android";
    vi.mocked(Keyboard.metrics).mockReturnValue({ screenY: 300 } as never);
    await send();
    expect(await told()).toEqual([]);
  });
});

describe("the messages are in order", () => {
  it.each([
    ["out-of-order", (all: ChatMessage[]) => [all[1]!, all[0]!, all[2]!]],
    [
      "twice",
      (all: ChatMessage[]) => [
        ...all,
        message(ANA, { id: all[0]!.id, client_message_id: "c-again" }),
      ],
    ],
    [
      "empty",
      (all: ChatMessage[]) => [...all, message(ANA, { content: "  " })],
    ],
  ])("says %s, once", async (code, spoil) => {
    await draw();
    await show({ messages: spoil(shown.messages) });
    await wait(5_000);
    await show({ messages: [...shown.messages, message(BEN)] });
    expect(await told()).toEqual([`messages-in-order: ${code}`]);
  });

  it("says nothing of one that rights itself within a second", async () => {
    await draw();
    const right = shown.messages;
    await show({ messages: [...right].reverse() });
    await wait(1_500);
    await show({ messages: right });
    expect(await told()).toEqual([]);
  });

  it("waits until the list is still", async () => {
    await draw();
    await wait(3_000);
    await show({ messages: [...shown.messages].reverse() });
    for (let at = 0; at < 40; at += 1) {
      await scroll();
      await wait(150);
    }
    const measured = vi.fn();
    phone.onMeasure = measured;
    await wait(500);
    expect(await told()).toEqual(["messages-in-order: out-of-order"]);
    // Nothing is measured for it.
    expect(measured).not.toHaveBeenCalled();
  });

  it("says nothing of what was wrong only while the list moved", async () => {
    await draw();
    await wait(3_000);
    const right = shown.messages;
    await show({ messages: [...right].reverse() });
    for (let at = 0; at < 40; at += 1) {
      await scroll();
      await wait(150);
    }
    await show({ messages: right });
    expect(await told()).toEqual([]);
  });

  it("says nothing of what isn't a message, nor of one that has nothing to show yet or any more", async () => {
    const [first, second, third] = [message(ANA), message(BEN), message(BEN)];
    asked.add(second.client_message_id);
    await draw({
      messages: [
        // The day before: a day line between them.
        { ...first, created_at: "2026-12-03T18:00:00Z" },
        second,
        // On its way with a photo, and one that failed.
        message(ME, { content: "", _status: "pending" }),
        message(ME, { content: "", _status: "failed" }),
        // A photo, a GIF and one that was deleted.
        message(ANA, { content: "", attachment_count: 1 }),
        message(ANA, { content: "", gif: { url: "g" } as never }),
        message(ANA, { content: "", is_deleted: true }),
        { ...third, created_at: new Date(NOON + 60 * 60_000).toISOString() },
      ],
      // The deleted one keeps its line, and a blocked member's is held.
      rows: (messages) =>
        messages.map((each) => ({
          message: each === messages.at(-1) ? { ...each, content: "" } : each,
          visibility: each === messages.at(-1) ? "tombstone" : "visible",
        })),
      // The "New" line, and a tile for someone who moved in.
      mark: { lastReadAt: first.created_at, count: 2 },
      movedIn: [
        {
          id: "u9",
          name: "Alex Kim",
          at: new Date(NOON + 30 * 60_000).toISOString(),
          photo: null,
        },
      ],
    });
    expect(await told()).toEqual([]);
  });
});

describe("nobody is shown by a stand-in name", () => {
  const standIn = { [ANA]: memberFallbackLabel(ANA) };

  it("says so of a name over a message, and nothing of whose", async () => {
    await draw({ called: standIn });
    await wait(3_000);
    await show({ messages: [...shown.messages, message(ANA)] });
    const rows = await rowsTold();
    expect(rows).toMatchObject([
      { kind: "check", name: "real-names", outcome: "failed", code: "message" },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/2f4a1c|Ana/);
  });

  it("says so of who is typing", async () => {
    // Drawn while the roster held no name for them, and not again since.
    await draw(
      { messages: [message(ME)] },
      ROSTER.map((each) =>
        each.user_id === ANA ? { ...each, display_name: "" } : each,
      ),
    );
    vi.spyOn(queries, "getQueryState").mockReturnValue({
      data: ROSTER,
    } as never);
    await wait(3_000);
    await show({ typing: [ANA] });
    expect(await told()).toEqual(["real-names: typing"]);
  });

  it("says so of somebody who joined since the roster was read, who writes and still has no name", async () => {
    await draw(
      { called: standIn },
      ROSTER.filter(({ user_id }) => user_id !== ANA),
    );
    await wait(3_000);
    const at = new Date().toISOString();
    await show({
      messages: [...shown.messages, message(ANA, { created_at: at })],
    });
    expect(await told()).toEqual(["real-names: message"]);
  });

  it("looks again when a name is learned, which should be on the rows", async () => {
    await draw(
      { called: standIn },
      ROSTER.filter(({ user_id }) => user_id !== ANA),
    );
    await wait(3_000);
    await act(
      async () => void queries.setQueryData(rosterQueryKey("chapter"), ROSTER),
    );
    expect(await told()).toEqual(["real-names: message"]);
  });

  it("says nothing while the roster lands late, once the rows have it", async () => {
    await draw({}, []);
    await show({ called: standIn, typing: [ANA] });
    await wait(900);
    await act(
      async () => void queries.setQueryData(rosterQueryKey("chapter"), ROSTER),
    );
    await wait(600);
    await show({ called: {} });
    expect(await told()).toEqual([]);
  });

  it.each([
    [
      "somebody the app holds no name for",
      ROSTER.filter(({ user_id }) => user_id !== ANA),
    ],
    [
      "somebody who never set one",
      ROSTER.map((each) =>
        each.user_id === ANA ? { ...each, display_name: "" } : each,
      ),
    ],
    [
      "somebody who calls themselves that",
      ROSTER.map((each) =>
        each.user_id === ANA
          ? { ...each, display_name: memberFallbackLabel(ANA) }
          : each,
      ),
    ],
  ])("says nothing of %s", async (_who, roster) => {
    await draw({ typing: [ANA] }, roster);
    await show({ called: standIn });
    expect(await told()).toEqual([]);
  });

  it("says nothing of a row that draws no name: one further down a run, one not mounted, a blocked member's", async () => {
    await draw({
      messages: [message(ANA), message(ANA), message(BEN)],
      rows: (messages) =>
        messages.map((each) => ({
          message: each,
          visibility: each.sender_id === BEN ? "tombstone" : "visible",
        })),
    });
    // Only the first of the run said who, and it has left the tree.
    phone.unmounted.add(shown.messages[0]!.client_message_id);
    await show({ called: { ...standIn, [BEN]: memberFallbackLabel(BEN) } });
    expect(await told()).toEqual([]);
  });
});

describe("nor by one in a reply's quote", () => {
  const standIn = { [ANA]: memberFallbackLabel(ANA) };
  const LEFT = "4c6e3f00-0000-4000-8000-000000000004";
  /** Somebody's message, and Ben's answer to it. */
  const answered = (
    sender: string | null = ANA,
    first: Partial<ChatMessage> = {},
    answer: Partial<ChatMessage> = {},
  ) => {
    const parent = message(sender, first);
    return [parent, message(BEN, { reply_to_id: parent.id, ...answer })];
  };
  /** Who the quote says wrote it, or null while it names nobody. */
  const quoted = () =>
    tree!.root
      .findAll(({ props }) => props.testID === "reply-quote.name")
      .map(({ props }) => String(props.children))[0] ?? null;

  it("says so, though the message's own row is right", async () => {
    await draw({ messages: answered(), quotedAs: standIn });
    expect(quoted()).toBe(memberFallbackLabel(ANA));
    expect(await told()).toEqual(["real-names: quote"]);
  });

  it.each<[string, ChatMessage[], string | null]>([
    ["somebody who has left", answered(LEFT), memberFallbackLabel(LEFT)],
    ["somebody whose account is gone", answered(null), UNKNOWN_MEMBER_LABEL],
    [
      "who wrote a message since deleted",
      answered(ANA, { is_deleted: true, content: "" }),
      "Ana Lima",
    ],
    ["a message further back than what is loaded", answered().slice(1), null],
  ])("says nothing of %s", async (_who, messages, name) => {
    await draw({ messages });
    expect(quoted()).toBe(name);
    expect(await told()).toEqual([]);
  });

  it("says nothing of a reply deleted before the second look, which quotes nobody", async () => {
    await draw({
      messages: answered(),
      quotedAs: standIn,
      rows: (messages) =>
        messages.map((each) => ({
          message: each,
          visibility: each.is_deleted ? "tombstone" : "visible",
        })),
    });
    await wait(1_500);
    const [parent, answer] = shown.messages;
    await show({
      messages: [parent!, { ...answer!, content: "", is_deleted: true }],
    });
    expect(quoted()).toBeNull();
    expect(await told()).toEqual([]);
  });

  it("says nothing of a name learned a moment later, once the quote has it", async () => {
    await draw({ messages: answered(), quotedAs: standIn }, []);
    await wait(900);
    await act(
      async () => void queries.setQueryData(rosterQueryKey("chapter"), ROSTER),
    );
    await wait(600);
    await show({ quotedAs: {} });
    expect(quoted()).toBe("Ana Lima");
    expect(await told()).toEqual([]);
  });
});

describe("a check that breaks", () => {
  const boom = () => {
    throw new Error("boom");
  };
  const reads: [string, () => unknown][] = [
    [
      "the rows",
      () =>
        checks.setList({
          rows: boom,
          placeOf: async () => null,
          scrolling: () => false,
        }),
    ],
    [
      "whether it scrolls",
      () =>
        checks.setList({
          rows: () => [],
          placeOf: async () => null,
          scrolling: boom,
        }),
    ],
    [
      "the names",
      () =>
        checks.nameDrawn({
          on: "message",
          messageId: "m-1",
          get drawn(): string {
            return boom();
          },
        }),
    ],
    ["a measurement", () => (phone.onMeasure = boom)],
  ];
  it.each(reads)(
    "at %s is told to the recorder's owner alone",
    async (_read, spoil) => {
      await draw();
      act(() => void spoil());
      await send();
      await wait(5_000);
      expect(recorded.broke).toHaveBeenCalledOnce();
      recorded.broke.mockClear();
      // The conversation is still there.
      expect(tree!.root.findByType(FlatList).props.data).toHaveLength(5);
    },
  );

  it("does nothing at all with no recorder", async () => {
    setRecorder(null);
    await draw();
    phone.scrolled = 400;
    phone.onMeasure = boom;
    await send();
    await wait(5_000);
    expect(await told()).toEqual([]);
  });
});
