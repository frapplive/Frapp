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
vi.mock("@repo/ui/phone/haptics", () => ({ pressHaptic: vi.fn() }));
vi.mock("./open-link", () => ({ openBodyLink: vi.fn() }));
/** Draws `name`, and counts how often it is put on the screen afresh. */
const counted = vi.hoisted(() => {
  const mounts: Record<string, number> = {};
  const part = (name: string) => async () => {
    const { createElement, useEffect } = await import("react");
    return (props: Record<string, unknown>) => {
      useEffect(() => {
        mounts[name] = (mounts[name] ?? 0) + 1;
      }, []);
      return createElement(name, props);
    };
  };
  return { mounts, part };
});
vi.mock("./message-card", async () => ({
  MessageCard: await counted.part("MessageCard")(),
}));
vi.mock("./link-preview", stub("LinkPreviewCard"));
vi.mock("./photo-viewer", stub("MessagePhotoViewer"));
vi.mock("./chat-hint-line", stub("ChatHintLine"));
vi.mock("./forwarded-card", stub("ForwardedCard"));
vi.mock("@repo/ui/phone/reply-quote", () => ({
  ReplyLine: "ReplyLine",
  ReplyBubble: "ReplyBubble",
}));
vi.mock("./message-files", async () => ({
  MessageAttachments: "MessageAttachments",
  MessageGifTile: await counted.part("MessageGifTile")(),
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
import { FORWARDED_ORIGINAL_DELETED } from "@repo/chat-core/forwarded";
import { formatMessageTime } from "@repo/formatting";
import {
  resetChatHintsForTest,
  seedChatHintForTest,
} from "@repo/hooks/chat-hints";
import { REPLY_QUOTE_STATES } from "@repo/hooks/reply-quote-states";
import { MESSAGE_WORDS } from "@repo/validation";
import { pressHaptic } from "@repo/ui/phone/haptics";
import { PickReactionContext } from "@/lib/chat/pick-reaction";
import { accent, color, opacity } from "@repo/theme/phone";
import { openChatFile } from "./message-files";
import { MessageRow, type RowKit } from "./message-row";
import { bubblesOf } from "@/test/bubbles";
import { flatStyle } from "@/test/flat-style";

/** One Frapp found in the viewer's own message. */
const HINT = {
  status: "on_calendar" as const,
  event: {
    id: "e1",
    name: "Dinner",
    start_time: "2026-12-04T19:00:00Z",
    end_time: "2026-12-04T20:00:00Z",
  },
};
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
    readerIds: null,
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
/** The first reaction there: the "+" comes after it. */
const reaction = () => drawn("reaction-chip.chip")[0]!;
const styleOf = (node: ReactTestInstance, pressed = false) =>
  flatStyle(node.props.style, pressed);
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
const textOf = (node: ReactTestInstance | string): string =>
  typeof node === "string" ? node : node.children.map(textOf).join("");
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
    expect(only("sender-face").props.onPress).toBeUndefined();
    expect(spoken()).toContain(TOMBSTONE_TEXT);
    expect(spoken()).not.toContain(MESSAGE_WORDS.edited);
    expect(spoken()).not.toContain(MESSAGE_WORDS.pinned);
    expect(drawn("message-words.marks")).toHaveLength(0);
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
    send(() => only("MessageAttachments").props.onRead([PHOTO]));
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
    expect(drawn("MessagePhotoViewer")).toHaveLength(0);
  });
});

it.each([
  ["", "Poll"],
  ["This poll has closed.", "This poll has closed."],
])("says a card it can't read in one quiet line: %j", (content, says) => {
  draw({ kind: "poll", content, payload: null });
  expect(textOf(only("message-words.words"))).toBe(says);
  expect(styleOf(only("message-words.words")).color).toBe(color.textMuted);
});

describe("press and hold", () => {
  it("opens the sheet from the name, the face, a quote, a card, a link's card and a GIF", () => {
    const openActions = vi.fn();
    const over = { openActions, ...quoting() };
    const reply = { reply_to_id: "r1", ...LINK, ...GIF };
    const holds = [
      () => texts("Jordan Ellis")[0]!.props.onLongPress,
      () => only("sender-face").props.onLongPress,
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
    // Each with a tap the member can feel.
    expect(pressHaptic).toHaveBeenCalledTimes(holds.length + 2);
  });

  it("leaves the name's hold to the row where a tap on it opens nothing", () => {
    draw({}, { openProfile: null });
    expect(texts("Jordan Ellis")[0]!.props.onLongPress).toBeUndefined();
  });

  // The dark around it says which one is held (`Held`).
  it("draws a held row as it was", () => {
    draw({}, { heldId: "m1" });
    expect(styleOf(row()).backgroundColor).toBeUndefined();
  });

  it("keeps a mention's own tint over the lit fill", () => {
    draw({}, {}, { lit: true });
    expect(styleOf(row()).backgroundColor).toBe(color.fillActive);
    const pinged = { mentions: ["me"] };
    draw(pinged, {}, { lit: true });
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
    for (const node of [byline, only("message-words.marks")])
      expect(node.props).toMatchObject({
        accessibilityElementsHidden: true,
        importantForAccessibility: "no-hide-descendants",
      });
    expect(row().props.accessible).toBe(false);
    expect(actionNames(row())).toEqual([]);
    expect(actionNames(only("row-spoken"))).toContain("message-actions");
    draw();
    expect(parentOf(texts("Jordan Ellis")[0]!).props).toMatchObject({
      accessibilityElementsHidden: false,
      importantForAccessibility: "auto",
    });
  });

  it("dims a sending card in every layout, and sides the viewer's own in Bubbles", () => {
    const sending = { ...CARD, ...MINE, _status: "pending" };
    const dimmed = () => styleOf(parentOf(only("MessageCard"))).opacity;
    draw(sending, { density: "bubbles" });
    expect(dimmed()).toBe(opacity.inFlight);
    expect(styleOf(parentOf(only("MessageCard"))).alignItems).toBe("flex-end");
    draw(sending);
    expect(dimmed()).toBe(opacity.inFlight);
    expect(styleOf(parentOf(only("MessageCard"))).alignItems).toBeUndefined();
  });

  it("takes Compact's name above a card, and on a note's first line", () => {
    const holdsWords = (node: ReactTestInstance) =>
      textOf(parentOf(parentOf(node))).includes("Vote by Friday");
    draw(CARD, { density: "compact" });
    expect(texts("Jordan Ellis")).toHaveLength(1);
    draw(NOTED, { density: "compact" });
    const names = texts("Jordan Ellis");
    expect(names).toHaveLength(1);
    expect((parentOf(parentOf(names[0]!)).type as unknown) === "Text").toBe(
      true,
    );
    expect(holdsWords(names[0]!)).toBe(true);
  });
});

describe("Edited and Pinned", () => {
  const under = () =>
    drawn("message-words.marks").map((node) => node.children.map(textOf));
  const both = { is_pinned: true, edited_at: "2026-12-04T19:00:00Z" };
  const { edited, pinned } = MESSAGE_WORDS;

  it("follow the words, or go under a card or a message with no words", () => {
    draw(both);
    expect(textOf(only("message-words.words"))).toMatch(
      new RegExp(`practice moved ${edited} ${pinned}$`),
    );
    expect(under()).toEqual([]);
    draw({ ...both, ...CARD });
    expect(under()).toEqual([[edited, pinned]]);
    draw({ ...both, content: "---" });
    expect(under()).toEqual([[edited, pinned]]);
  });

  it("sit on the speaker's side, and in the bubble's ink", () => {
    draw({ ...both, ...CARD, ...MINE }, { density: "bubbles" });
    expect(styleOf(only("message-words.marks")).alignSelf).toBe("flex-end");
    draw({ ...both, ...MINE }, { density: "bubbles" });
    expect(styleOf(texts(` ${pinned}`)[0]!).color).toBe(accent.onPrimary);
    draw({ ...MINE, is_deleted: true }, { density: "bubbles" });
    expect(styleOf(texts(MESSAGE_WORDS.deleted)[0]!).color).toBe(
      accent.onPrimary,
    );
  });
});

describe("a flag someone put on it (#3921)", () => {
  const flagged = {
    flagOf: () => ({
      flag: "important",
      label: "Important",
      important: true,
      flaggedBy: "Sam",
    }),
  };
  const caption = "Important · flagged by Sam";

  it("follows the words in red, and is said with the row", () => {
    draw({}, flagged);
    expect(styleOf(texts(` ${caption}`)[0]!).color).toBe(color.bad);
    expect(spoken()).toContain(caption);
  });

  it("goes on the byline in Bubbles, never in the bubble's fill", () => {
    draw(MINE, { density: "bubbles", ...flagged });
    expect(texts(caption)).toHaveLength(1);
    expect(textOf(only("byline.row"))).toContain(caption);
    expect(textOf(only("message-words.words"))).not.toContain(caption);
  });

  it("goes under a message with no words", () => {
    draw({ content: "---" }, flagged);
    expect(textOf(only("message-words.marks"))).toBe(caption);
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
    expect(only("sender-face").props.accessible).toBe(false);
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
    return Number(styleOf(only("reaction-chip.row")).marginTop) < 0;
  };

  it("ride a bubble of words, Edited or not", () => {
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
    expect(drawn("reaction-chip.chip")).toHaveLength(0);
    expect(drawn("skeleton.control").length).toBeGreaterThan(0);
  });

  it("don't answer a press where the member can't react", () => {
    draw(REACTED, { canReact: false });
    const chip = reaction();
    expect(styleOf(chip, true)).toEqual(styleOf(chip));
    draw(REACTED);
    expect(styleOf(reaction(), true)).not.toEqual(styleOf(reaction()));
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
    seedChatHintForTest("m1", HINT);
    draw({ ...MINE, thread }, bubbles, {
      hints: true,
      albumOffer: OFFER as never,
    });
    expect(only("ChatHintLine").props.own).toBe(true);
    resetChatHintsForTest();
    expect(only("AlbumOfferLine").props.own).toBe(true);
    expect(styleOf(only("thread-summary.frame")).alignSelf).toBe("flex-end");
    draw({ ...MINE, _status: "failed" }, bubbles);
    expect(styleOf(only("message-line.row")).justifyContent).toBe("flex-end");
    draw({ thread }, bubbles, { albumOffer: OFFER as never });
    expect(only("AlbumOfferLine").props.own).toBe(false);
    expect(styleOf(only("thread-summary.frame")).alignSelf).toBe("flex-start");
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
    expect(drawn("thread-summary.frame")).toHaveLength(0);
  });
});

describe("the photo viewer", () => {
  const viewer = (over: Extra = {}) => {
    draw({ attachment_count: 2 }, over);
    send(() => only("MessageAttachments").props.onRead([PHOTO, PDF]));
    return only("MessagePhotoViewer").props;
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

describe("a conversation that changes layout", () => {
  it("keeps what is open in a card and a GIF, and what it had read", () => {
    for (const extra of [CARD, GIF]) {
      const part = extra === CARD ? "MessageCard" : "MessageGifTile";
      draw(extra);
      const before = counted.mounts[part];
      for (const density of ["bubbles", "compact", "cozy"]) {
        redraw(extra, { density });
        expect(drawn(part)).toHaveLength(1);
      }
      expect(counted.mounts[part]).toBe(before);
    }
  });
});

describe("Bubbles' sides and colours", () => {
  const bubbles = { density: "bubbles" };

  it("sit the viewer's own on the right in the accent, and others' on the left with an edge", () => {
    draw(MINE, bubbles);
    const own = bubblesOf(tree!.root, "own")[0]!;
    expect(styleOf(parentOf(own)).alignItems).toBe("flex-end");
    expect(styleOf(own)).toMatchObject({
      backgroundColor: accent.primary,
      maxWidth: "80%",
    });
    draw({}, bubbles);
    const theirs = bubblesOf(tree!.root, "theirs")[0]!;
    expect(styleOf(parentOf(theirs)).alignItems).toBe("flex-start");
    expect(styleOf(theirs)).toMatchObject({
      backgroundColor: color.raised,
      borderColor: color.line,
    });
  });

  it("stand each chip over the bubble on an opaque base, the viewer's in the accent", () => {
    draw({ reactions: { [`reaction:${THUMBS}`]: ["me"] } }, bubbles);
    const chip = reaction();
    expect(styleOf(parentOf(chip)).backgroundColor).toBe(color.raised);
    expect(styleOf(chip)).toMatchObject({
      borderColor: accent.border,
      backgroundColor: accent.subtleBg,
    });
  });
});

describe("what a row shows and says of its state", () => {
  it("dims the words still sending, and says a failed one in red", () => {
    draw({ _status: "pending" });
    expect(styleOf(only("message-words.words")).opacity).toBe(opacity.inFlight);
    draw({ _status: "failed" });
    expect(styleOf(texts(MESSAGE_WORDS.notSent)[0]!).color).toBe(color.bad);
  });

  it("dims its GIF while it sends, in every layout", () => {
    for (const density of ["cozy", "compact", "bubbles"]) {
      draw({ ...GIF, content: "", _status: "pending" }, { density });
      expect(only("MessageGifTile").props.sending).toBe(true);
    }
    draw({ ...GIF, content: "" });
    expect(only("MessageGifTile").props.sending).toBe(false);
  });

  it("says a direct message was read, or only sent", () => {
    draw(MINE, {}, { receipt: "read" });
    expect(spoken()).toMatch(/, Read$/);
    draw(MINE, {}, { receipt: "sent" });
    expect(spoken()).toMatch(/, Sent$/);
    draw(MINE);
    expect(spoken()).toMatch(/practice moved$/);
  });

  it.each<[string, Extra, Props]>([
    ["a failed send", { _status: "failed" }, {}],
    ["an album offer", {}, { albumOffer: OFFER as never }],
    ["a hint", {}, { hints: true }],
  ])(
    "is read in turn over %s, so its answers can be reached",
    (what, extra, props) => {
      if (what === "a hint") seedChatHintForTest("m1", HINT);
      draw({ ...MINE, ...extra }, {}, props);
      expect(row().props.accessible).toBe(false);
      expect(row().props.accessibilityActions).toBeUndefined();
      const { accessible, accessibilityLabel, accessibilityActions } =
        only("row-spoken").props;
      expect(accessible).toBe(true);
      expect(accessibilityLabel).toMatch(/^Jordan Ellis, /);
      expect(accessibilityActions).not.toHaveLength(0);
      resetChatHintsForTest();
    },
  );

  it("marks a mention with the accent's tint and bar", () => {
    draw({ mentions: ["me"] });
    expect(styleOf(only("message-mentions-viewer"))).toMatchObject({
      backgroundColor: accent.subtleBg,
      borderLeftColor: accent.primary,
      borderLeftWidth: 2,
    });
  });

  it("draws the sender's own photo", () => {
    const author = { ...kit().authorOf(message()), src: "https://a.test/me" };
    draw({}, { authorOf: () => author });
    expect(
      JSON.stringify(
        all((node) => !!node.props.source).map((n) => n.props.source),
      ),
    ).toContain("https://a.test/me");
  });

  it("reads a link's card, and only what a forwarded copy's card shows", () => {
    draw(LINK);
    expect(spoken()).toContain("A page");
    draw(FORWARDED);
    expect(spoken()).toContain("Maya: orig");
    draw(FORWARDED, {
      forwardOf: () => ({ hidden: "Hidden", author: "Maya", channel: "x" }),
    });
    expect(spoken()).toContain("Hidden");
    expect(spoken()).not.toMatch(/orig|Maya/);
    draw({ forwarded_from: { content: "orig", deleted: true } });
    expect(spoken()).toContain(FORWARDED_ORIGINAL_DELETED);
    expect(spoken()).not.toContain("orig,");
  });

  it("gives a forwarded copy's GIF its tile", () => {
    draw(FORWARDED);
    const tile = only("ForwardedCard").props.gif(GIF.gif);
    expect(tile.props).toMatchObject({ gif: GIF.gif, own: false });
  });
});

describe("the row's actions for a screen reader", () => {
  const fire = (node: ReactTestInstance, name: string) =>
    send(() =>
      node.props.onAccessibilityAction({ nativeEvent: { actionName: name } }),
    );

  it("open a photo in the viewer and any other file as a file", () => {
    draw({ attachment_count: 2 });
    send(() => only("MessageAttachments").props.onRead([PHOTO, PDF]));
    fire(row(), "open-file:1");
    expect(openChatFile).toHaveBeenCalledWith(PDF.download_url);
    expect(only("MessagePhotoViewer").props.openId).toBeNull();
    fire(row(), "open-file:0");
    expect(only("MessagePhotoViewer").props.openId).toBe(PHOTO.id);
  });

  it("are each named, in every layout, on a card's own point too", () => {
    for (const density of CHAT_DENSITIES) {
      const reply = { ...REACTED, reply_to_id: "r1" };
      const over = { density, ...quoting() };
      draw(reply, over);
      const names = actionNames(row());
      expect(names).toEqual(
        expect.arrayContaining([
          "message-actions",
          "go-to-original",
          "open-profile",
          "reaction:0",
          "pick-reaction",
        ]),
      );
      for (const { label } of row().props.accessibilityActions)
        expect(label).not.toBe("");
      draw({ ...reply, ...CARD }, over);
      const point = only("row-spoken");
      expect(actionNames(point)).toEqual(names);
      expect(point.props.accessibilityLabel).toContain("Jordan Ellis");
    }
  });
});

describe.each(CHAT_DENSITIES)("in %s", (density) => {
  it("sides a message only in Bubbles, and says it is sending", () => {
    draw({ ...MINE, ...GIF, _status: "pending" }, { density });
    expect(only("MessageGifTile").props.own).toBe(density === "bubbles");
    expect(spoken()).toContain(MESSAGE_WORDS.sending);
  });
});
