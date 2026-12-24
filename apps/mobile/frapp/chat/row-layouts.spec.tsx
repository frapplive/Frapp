import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { Keyboard } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import type { ChatMessage } from "@repo/chat-core/types";

/**
 * What a row hands its layouts and its parts (#8986). The parts with specs of
 * their own are stubbed: those say what each one draws.
 */
const stub = vi.hoisted(() => (name: string) => () => ({
  [name]: name,
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/lib/haptics", () => ({ pressHaptic: vi.fn() }));
vi.mock("./open-link", () => ({ openBodyLink: vi.fn() }));
vi.mock("./message-card", stub("MessageCard"));
vi.mock("./link-preview", stub("LinkPreviewCard"));
vi.mock("./photo-viewer", stub("PhotoViewer"));
vi.mock("./chat-hint-line", stub("ChatHintLine"));
vi.mock("./forwarded-card", stub("ForwardedCard"));
vi.mock("./reply-quote", () => ({
  ReplyLine: "ReplyLine",
  ReplyBubble: "ReplyBubble",
}));
vi.mock("./message-files", () => ({
  MessageFiles: "MessageFiles",
  MessageGifTile: "MessageGifTile",
  openChatFile: vi.fn(),
  spokenFiles: () => "files",
}));
vi.mock("./album-offer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./album-offer")>()),
  AlbumOfferLine: "AlbumOfferLine",
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import { CHAT_DENSITIES } from "@repo/chat-core/density";
import { formatMessageTime } from "@repo/formatting";
import { REPLY_QUOTE_STATES } from "@repo/hooks/reply-quote-states";
import { MESSAGE_WORDS } from "@repo/validation";
import { PickReactionContext } from "@/lib/chat/pick-reaction";
import { accent, color, opacity } from "../theme";
import { MessageRow, type RowKit } from "./message-row";

const THUMBS = String.fromCodePoint(0x1f44d);
const REACTED = { reactions: { [`reaction:${THUMBS}`]: ["u3"] } };
const PHOTO = {
  id: "f1",
  filename: "a.jpg",
  content_type: "image/jpeg",
  download_url: "https://files.test/a",
};
const PDF = { ...PHOTO, id: "f2", content_type: "application/pdf" };
const GIF = { gif: { title: "Cat" } };
const LINK = { link_preview: { url: "https://a.test", title: "A page" } };
const FORWARDED = { forwarded_from: { content: "orig" } };
const OFFER = {
  onMake: vi.fn(),
  onKeep: null,
  keeping: false,
  onDismiss: vi.fn(),
};
const CARD = { kind: "announcement", payload: { body: "Hi" }, content: "Hi" };
const NOTED = {
  kind: "poll",
  content: "Vote by Friday",
  payload: {
    question: "Venue?",
    options: [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ],
    closes_at: null,
    content_is_label: false,
  },
};
const AUDIT = {
  kind: "system_audit",
  payload: { actor_user_id: "u9", table: "roles", action: "update" },
};
const MINE = { sender_id: "me" };

type Extra = Record<string, unknown>;
type Props = Partial<ComponentProps<typeof MessageRow>>;

function message(extra: Extra = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "ch1",
    sender_id: "u1",
    content: "practice moved",
    kind: "text",
    payload: null,
    reply_to_id: null,
    created_at: "2026-12-04T18:00:00Z",
    edited_at: null,
    is_deleted: false,
    is_pinned: false,
    attachment_count: 0,
    reactions: {},
    mentions: [],
    _status: "confirmed",
    ...extra,
  } as unknown as ChatMessage;
}

function kit(over: Extra = {}): RowKit {
  return {
    viewerId: "me",
    density: "cozy",
    authorOf: () => ({
      name: "Jordan Ellis",
      src: null,
      tint: null,
      roleColor: null,
      flair: true,
      profileId: "u1",
    }),
    flair: { on: false, candles: null },
    canReact: true,
    blockState: {
      status: "ready",
      ids: new Set(),
      unblocked: new Set(),
      cleared: new Set(),
    },
    openProfile: vi.fn(),
    openActions: vi.fn(),
    openThread: vi.fn(),
    forwardOf: () => ({ hidden: null, author: "Maya", channel: "x" }),
    toggleReaction: vi.fn(),
    retry: vi.fn(),
    discard: vi.fn(),
    nameOf: (id: string) => `Person ${id}`,
    act: null,
    memberCount: null,
    ...over,
  } as unknown as RowKit;
}

const QUOTE = { ...REPLY_QUOTE_STATES[0]!.quote, opens: true };
const quoting = () => ({
  quotes: { get: () => QUOTE, subscribe: () => () => undefined },
  jumpTo: vi.fn(),
});

let tree: ReactTestRenderer | undefined;
const pickReaction = vi.fn();
const element = (row: ChatMessage, over: Extra, props: Props) => (
  <PickReactionContext.Provider value={pickReaction}>
    <MessageRow
      message={row}
      startsRun
      endsRun
      tombstone={false}
      kit={kit(over)}
      {...props}
    />
  </PickReactionContext.Provider>
);
function draw(extra: Extra = {}, over: Extra = {}, props: Props = {}) {
  act(() => tree?.unmount());
  act(() => {
    tree = create(element(message(extra), over, props));
  });
  return tree!.root;
}
const redraw = (extra: Extra = {}, over: Extra = {}, props: Props = {}) =>
  act(() => tree!.update(element(message(extra), over, props)));

const all = (match: (node: ReactTestInstance) => boolean) =>
  tree!.root.findAll((node) => typeof node.type === "string" && match(node));
/** The host nodes drawn as `name`: a `testID`, or a stubbed part. */
const drawn = (name: string) =>
  all((node) => node.props.testID === name || (node.type as unknown) === name);
const only = (name: string) => {
  const found = drawn(name);
  expect(found, name).toHaveLength(1);
  return found[0]!;
};
const styleOf = (node: ReactTestInstance, pressed = false) => {
  const { style } = node.props;
  return Object.assign(
    {},
    ...[typeof style === "function" ? style({ pressed }) : style]
      .flat(Infinity)
      .filter(Boolean),
  ) as Record<string, unknown>;
};
/** What a node is drawn in: its nearest parent on the screen. */
const parentOf = (node: ReactTestInstance): ReactTestInstance =>
  typeof node.parent!.type === "string" ? node.parent! : parentOf(node.parent!);
const texts = (words: string) =>
  all(
    (node) =>
      (node.type as unknown) === "Text" &&
      node.children.filter((child) => typeof child === "string").join("") ===
        words,
  );
const row = () => all((node) => node.props.onPress === rowPress())[0]!;
const rowPress = () =>
  all((node) => (node.type as unknown) === "Pressable")[0]!.props.onPress;
const actionNames = (node: ReactTestInstance) =>
  ((node.props.accessibilityActions ?? []) as { name: string }[]).map(
    ({ name }) => name,
  );
const spoken = () => row().props.accessibilityLabel as string;
const send = (fn: () => void) => act(() => fn());

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("a blocked member's one line", () => {
  const blocked = (extra: Extra = {}, over: Extra = {}, props: Props = {}) =>
    draw(extra, over, { tombstone: true, ...props });

  it("offers no sheet, page, mark, card or thread", () => {
    blocked({ edited_at: "2026-12-04T19:00:00Z", is_pinned: true });
    expect(row().props.onLongPress).toBeUndefined();
    expect(actionNames(row())).toEqual([]);
    expect(only("row-face").props.onPress).toBeUndefined();
    expect(spoken()).toContain(TOMBSTONE_TEXT);
    expect(spoken()).not.toContain(MESSAGE_WORDS.edited);
    expect(spoken()).not.toContain(MESSAGE_WORDS.pinned);
    expect(drawn("row-marks")).toHaveLength(0);
    blocked(CARD);
    expect(drawn("MessageCard")).toHaveLength(0);
    expect(texts(TOMBSTONE_TEXT)).toHaveLength(1);
  });

  it("draws no forwarded copy, mention tint or hint", () => {
    blocked(FORWARDED);
    expect(drawn("ForwardedCard")).toHaveLength(0);
    blocked({ mentions: ["me"] });
    expect(drawn("message-mentions-viewer")).toHaveLength(0);
    blocked(MINE, {}, { hints: true });
    expect(drawn("ChatHintLine")).toHaveLength(0);
  });
});

describe("a deleted message", () => {
  it("says nothing it said before", () => {
    draw({ is_deleted: true, ...FORWARDED, ...LINK });
    expect(drawn("ForwardedCard")).toHaveLength(0);
    expect(spoken()).not.toContain("A page");
  });

  it("drops the files and GIF it had read", () => {
    draw({ attachment_count: 1, ...GIF });
    send(() => only("MessageFiles").props.onRead([PHOTO]));
    send(() =>
      only("MessageGifTile").props.onControl({
        playing: false,
        toggle: vi.fn(),
      }),
    );
    expect(actionNames(row())).toEqual(
      expect.arrayContaining(["open-file:0", "toggle-gif"]),
    );
    redraw({ attachment_count: 1, ...GIF, is_deleted: true });
    expect(actionNames(row())).not.toContain("open-file:0");
    expect(actionNames(row())).not.toContain("toggle-gif");
    expect(drawn("PhotoViewer")).toHaveLength(0);
  });
});

describe("press and hold", () => {
  it("opens the sheet from the name, the face, a quote, a card, a link's card and a GIF", () => {
    const openActions = vi.fn();
    const over = { openActions, ...quoting() };
    const reply = { reply_to_id: "r1", ...LINK, ...GIF };
    const holds = [
      () => texts("Jordan Ellis")[0]!.props.onLongPress,
      () => only("row-face").props.onLongPress,
      () => only("ReplyLine").props.onLongPress,
      () => only("LinkPreviewCard").props.onLongPress,
      () => only("MessageGifTile").props.onLongPress,
    ];
    draw(reply, over);
    for (const hold of holds) send(hold());
    expect(openActions).toHaveBeenCalledTimes(holds.length);
    draw(reply, { ...over, density: "bubbles" });
    send(only("ReplyBubble").props.onLongPress);
    draw(CARD, over);
    send(only("MessageCard").props.onHold);
    expect(openActions).toHaveBeenCalledTimes(holds.length + 2);
  });

  it("leaves the name's hold to the row where a tap on it opens nothing", () => {
    draw({}, { openProfile: null });
    expect(texts("Jordan Ellis")[0]!.props.onLongPress).toBeUndefined();
  });

  it("lights the row its sheet is up for, only where it has one", () => {
    draw({}, { heldId: "m1" });
    expect(styleOf(row()).backgroundColor).toBe(color.held);
    draw({}, { heldId: "m1", openActions: undefined });
    expect(styleOf(row()).backgroundColor).toBeUndefined();
  });

  it("keeps a mention's own tint over the lit and held fills", () => {
    const pinged = { mentions: ["me"] };
    draw(pinged, {}, { lit: true });
    expect(styleOf(row()).backgroundColor).toBeUndefined();
    draw(pinged, { heldId: "m1" });
    expect(styleOf(row()).backgroundColor).toBeUndefined();
  });

  it("closes the keyboard on a tap, on a message and on an audit line", () => {
    const dismiss = vi.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
    for (const extra of [{}, AUDIT]) {
      draw(extra);
      send(row().props.onPress);
    }
    expect(dismiss).toHaveBeenCalledTimes(2);
  });
});

describe("the day a row names", () => {
  it.each([
    ["a message", {}],
    ["an audit line", AUDIT],
  ])("moves on at midnight with nothing else redrawing %s", (_, extra) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 3, 23, 59, 30) });
    draw({
      ...extra,
      created_at: new Date(2026, 11, 3, 14, 0).toISOString(),
    });
    expect(spoken()).not.toContain("Yesterday");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(spoken()).toContain("Yesterday at 2:00 PM");
  });
});

describe("a card's row", () => {
  it("keeps the name, time and marks from being read twice, and the row from being one element", () => {
    draw({ ...CARD, is_pinned: true });
    const byline = parentOf(texts("Jordan Ellis")[0]!);
    for (const node of [byline, only("row-marks")])
      expect(node.props).toMatchObject({
        accessibilityElementsHidden: true,
        importantForAccessibility: "no-hide-descendants",
      });
    expect(row().props.accessible).toBe(false);
    expect(actionNames(row())).toEqual([]);
    expect(actionNames(only("card-row-actions"))).toContain("message-actions");
    draw();
    expect(parentOf(texts("Jordan Ellis")[0]!).props).toMatchObject({
      accessibilityElementsHidden: false,
      importantForAccessibility: "auto",
    });
  });

  it("dims a sending card in Bubbles alone, where no row or bubble does", () => {
    const sending = { ...CARD, ...MINE, _status: "pending" };
    const dimmed = () => styleOf(parentOf(only("MessageCard"))).opacity;
    draw(sending, { density: "bubbles" });
    expect(dimmed()).toBe(opacity.inFlight);
    expect(styleOf(parentOf(only("MessageCard"))).alignItems).toBe("flex-end");
    draw(sending);
    expect(dimmed()).toBeUndefined();
    expect(styleOf(parentOf(only("MessageCard"))).alignItems).toBeUndefined();
  });

  it("takes Compact's name above a card, and on a note's first line", () => {
    draw(CARD, { density: "compact" });
    expect(texts("Jordan Ellis")).toHaveLength(1);
    draw(NOTED, { density: "compact" });
    expect(texts("Jordan Ellis")).toHaveLength(1);
  });
});

describe("Edited and Pinned", () => {
  const under = () => drawn("row-marks").map((node) => node.children.join(""));
  const both = { is_pinned: true, edited_at: "2026-12-04T19:00:00Z" };
  const { edited, pinned } = MESSAGE_WORDS;

  it("follow the words, or go under a card or a message with no words", () => {
    draw(both);
    expect(texts(` ${edited} ${pinned}`)).toHaveLength(1);
    expect(under()).toEqual([]);
    draw({ ...both, ...CARD });
    expect(under()).toEqual([`${edited} ${pinned}`]);
    draw({ ...both, content: "---" });
    expect(texts(` ${edited}`)).toHaveLength(1);
    expect(under()).toEqual([pinned]);
  });

  it("sit on the speaker's side, and in the bubble's ink", () => {
    draw({ ...both, ...CARD, ...MINE }, { density: "bubbles" });
    expect(styleOf(only("row-marks")).alignSelf).toBe("flex-end");
    draw({ ...both, ...MINE }, { density: "bubbles" });
    expect(styleOf(texts(` ${edited} ${pinned}`)[0]!).color).toBe(
      accent.onPrimary,
    );
    draw({ ...MINE, is_deleted: true }, { density: "bubbles" });
    expect(styleOf(texts(MESSAGE_WORDS.deleted)[0]!).color).toBe(
      accent.onPrimary,
    );
  });
});

describe("the name", () => {
  it("wraps where it leads Compact's words, and holds to one line elsewhere", () => {
    draw({}, { density: "compact" });
    expect(texts("Jordan Ellis")[0]!.props.numberOfLines).toBeUndefined();
    draw();
    expect(texts("Jordan Ellis")[0]!.props.numberOfLines).toBe(1);
  });

  it("leads Compact's row even over words that draw nothing", () => {
    draw({ content: "---" }, { density: "compact" });
    expect(texts("Jordan Ellis")).toHaveLength(1);
  });

  it("puts no season's mark over the viewer's own bubble", () => {
    const flair = { flair: { on: true, candles: null } };
    const at = formatMessageTime("2026-12-04T18:00:00Z");
    const byline = () => parentOf(texts(at)[0]!).children.length;
    draw(MINE, { density: "bubbles" });
    const plain = byline();
    draw(MINE, { density: "bubbles", ...flair });
    expect(byline()).toBe(plain);
  });

  it("leaves the face to the row's label, for a screen reader", () => {
    draw();
    expect(only("row-face").props.accessible).toBe(false);
  });
});

describe("a reply's line", () => {
  it("starts under the face in Cozy, and at the words' edge in Compact", () => {
    const anchor = (density: string) => {
      draw({ reply_to_id: "r1" }, { density, ...quoting() });
      const { from, to } = only("ReplyLine").props;
      return { from, to };
    };
    const cozy = anchor("cozy");
    expect(cozy.from).toBeGreaterThan(0);
    expect(cozy.to).toBeGreaterThan(cozy.from);
    expect(anchor("compact").from).toBe(0);
  });
});

describe("where the reactions sit in Bubbles (#8029)", () => {
  const overlaps = (extra: Extra, props: Props = {}) => {
    draw({ ...REACTED, ...extra }, { density: "bubbles" }, props);
    return Number(styleOf(only("reaction-chips")).marginTop) < 0;
  };

  it("ride a bubble of words, and of a deleted link's", () => {
    expect(overlaps({})).toBe(true);
    expect(overlaps({ edited_at: "2026-12-04T19:00:00Z" })).toBe(true);
  });

  it.each<[string, Extra, Props]>([
    ["no words", { content: "---" }, {}],
    ["a card under its note", NOTED, {}],
    ["a forwarded copy", FORWARDED, {}],
    ["a link's card", LINK, {}],
    ["files", { attachment_count: 1 }, {}],
    ["a GIF", GIF, {}],
    ["an album offer", {}, { albumOffer: OFFER as never }],
    [
      "Pinned on its own line",
      { content: "---", is_pinned: true, edited_at: "2026-12-04T19:00:00Z" },
      {},
    ],
  ])("sit below %s", (_, extra, props) => {
    expect(overlaps(extra, props)).toBe(false);
  });
});

describe("the reactions", () => {
  it("draw a place for chips that wait for the block list", () => {
    draw(REACTED, {
      blockState: {
        status: "loading",
        ids: new Set(),
        unblocked: new Set(),
        cleared: new Set(),
      },
    });
    expect(drawn("reaction-chip")).toHaveLength(0);
    expect(drawn("reaction-coming").length).toBeGreaterThan(0);
  });

  it("don't answer a press where the member can't react", () => {
    draw(REACTED, { canReact: false });
    const chip = only("reaction-chip");
    expect(styleOf(chip, true)).toEqual(styleOf(chip));
    draw(REACTED);
    expect(styleOf(only("reaction-chip"), true)).not.toEqual(
      styleOf(only("reaction-chip")),
    );
  });
});

describe("what sits under the words", () => {
  const bubbles = { density: "bubbles" };

  it("sits on the viewer's own side in Bubbles", () => {
    const thread = {
      reply_count: 2,
      last_reply_at: null,
      recent_sender_ids: [],
    };
    draw({ ...MINE, thread }, bubbles, {
      hints: true,
      albumOffer: OFFER as never,
    });
    expect(only("ChatHintLine").props.end).toBe(true);
    expect(only("AlbumOfferLine").props.end).toBe(true);
    expect(styleOf(only("thread-summary")).alignSelf).toBe("flex-end");
    draw({ ...MINE, _status: "failed" }, bubbles);
    expect(
      styleOf(parentOf(texts(MESSAGE_WORDS.notSent)[0]!)).justifyContent,
    ).toBe("flex-end");
    draw({ thread }, bubbles, { albumOffer: OFFER as never });
    expect(only("AlbumOfferLine").props.end).toBe(false);
    expect(styleOf(only("thread-summary")).alignSelf).toBe("flex-start");
  });

  it("shows three of who answered at most, and no thread with no replies", () => {
    const thread = {
      reply_count: 5,
      last_reply_at: null,
      recent_sender_ids: ["a", "b", "c", "d"],
    };
    const nameOf = vi.fn((id: string) => `Person ${id}`);
    draw({ thread }, { nameOf });
    expect(nameOf.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c"]);
    draw({ thread: { ...thread, reply_count: 0 } });
    expect(drawn("thread-summary")).toHaveLength(0);
  });
});

describe("the photo viewer", () => {
  const viewer = (over: Extra = {}) => {
    draw({ attachment_count: 2 }, over);
    send(() => only("MessageFiles").props.onRead([PHOTO, PDF]));
    return only("PhotoViewer").props;
  };

  it("holds the photos alone", () => {
    expect(viewer().photos).toEqual([PHOTO]);
  });

  it("offers Reply and Go to message only where the screen can", () => {
    expect(viewer().onReply).toBeUndefined();
    expect(viewer().onGoTo).toBeUndefined();
    const startReply = vi.fn();
    const jumpTo = vi.fn();
    const { onReply, onGoTo } = viewer({ startReply, jumpTo });
    onReply();
    onGoTo();
    expect(startReply).toHaveBeenCalledOnce();
    expect(jumpTo).toHaveBeenCalledWith("m1");
  });
});

describe.each(CHAT_DENSITIES)("in %s", (density) => {
  it("sides a message only in Bubbles, and says it is sending", () => {
    draw({ ...MINE, ...GIF, _status: "pending" }, { density });
    expect(only("MessageGifTile").props.own).toBe(density === "bubbles");
    expect(spoken()).toContain(MESSAGE_WORDS.sending);
  });
});
