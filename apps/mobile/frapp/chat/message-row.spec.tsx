import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";

const state = vi.hoisted(() => ({
  opened: [] as string[],
  task: undefined as Record<string, unknown> | null | undefined,
  /** What `/frapp-links/resolve` answered, by record id. */
  resolved: {} as Record<string, Record<string, unknown> | null | undefined>,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("./open-link", () => ({
  openBodyLink: (href: string) => state.opened.push(href),
}));
vi.mock("@repo/hooks", async () => {
  const tasks = await vi.importActual<
    typeof import("@repo/hooks/task-mentions")
  >("@repo/hooks/task-mentions");
  const records = await vi.importActual<
    typeof import("@repo/hooks/record-mentions")
  >("@repo/hooks/record-mentions");
  return {
    recordMentionShown: records.recordMentionShown,
    useRecordMention: ({ id }: { id: string }) => ({
      data: state.resolved[id],
    }),
    taskMentionShown: tasks.taskMentionShown,
    useChapterAccent: () => null,
    useNowDate: () => new Date("2026-12-05T12:00:00Z"),
    useTaskMention: () => ({ data: state.task }),
    useLinkPreviewImage: () => ({
      data: "https://cdn.test/preview.png",
      isPending: false,
    }),
  };
});

import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import type { BlockState } from "@repo/chat-core/blocks";
import { REPLY_QUOTE_STATES } from "@repo/hooks/reply-quote-states";
import type { ReplyQuote, ReplyQuotes } from "@repo/hooks/reply-quotes";
import { PickReactionContext } from "@/lib/chat/pick-reaction";
import {
  SEE_WHO_REACTED_A11Y_LABEL,
  SeeReactionsContext,
} from "@/lib/chat/see-reactions";
import {
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  TASK_MENTION_HIDDEN_LABEL,
  recordMentionToken,
  taskMentionToken,
} from "@repo/validation";
import { CHAT_DENSITY_OPTIONS } from "@repo/chat-core/density";
import { formatMessageTime } from "@repo/formatting";
import {
  accent,
  color,
  font,
  italicFont,
  monoFont,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { emojiImageUrl } from "@/test/emoji";
import { drawnText, screenText } from "@/test/screen-text";
// The hint's own drawing is covered in `chat-hint-line.spec.tsx`; here,
// only which rows carry it (#7870).
vi.mock("./chat-hint-line", async () => {
  const { Text } = await import("react-native");
  return {
    ChatHintLine: ({ messageId }: { messageId: string }) => (
      <Text testID="hint-under">{messageId}</Text>
    ),
  };
});
import {
  resetChatHintsForTest,
  seedChatHintForTest,
} from "@repo/hooks/chat-hints";
import { menorahGlyph } from "@repo/chat-core/holiday-flair";
import Svg from "react-native-svg";
import { MessageRow, type RowKit } from "./message-row";
import { OnBackground } from "@repo/ui/phone/message-words";
import { CONVERSATION_QUIET_INK } from "@/frapp/ui/on-wash";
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
const ROLE_COLOR = "role-colour";
const READY_NO_BLOCKS: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};
const TASK_ID = "3f0e6c1a-8b7d-4e2f-9a1c-5d6e7f8a9b0c";

function message(
  content: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  return {
    id: "m1",
    client_message_id: "c1",
    channel_id: "ch1",
    sender_id: "u1",
    content,
    created_at: "2026-12-04T18:00:00Z",
    updated_at: "2026-12-04T18:00:00Z",
    edited_at: null,
    is_deleted: false,
    reactions: {},
    mentions: [],
    _status: "confirmed",
    ...extra,
  } as unknown as ChatMessage;
}

function kit(over: Partial<RowKit> = {}): RowKit {
  return {
    viewerId: "u2",
    density: "cozy",
    authorOf: () => ({
      name: "Jordan Ellis",
      src: null,
      tint: null,
      roleColor: null,
      flair: true,
    }),
    flair: { on: false, candles: null },
    canReact: true,
    blockState: READY_NO_BLOCKS,
    toggleReaction: vi.fn(),
    retry: vi.fn(),
    discard: vi.fn(),
    nameOf: (id) => `Person ${id}`,
    act: vi.fn(),
    readerIds: null,
    ...over,
  };
}

/** What a node is drawn in: its nearest parent on the screen. */
function drawnParent(node: ReactTestInstance): ReactTestInstance {
  const parent = node.parent!;
  return typeof parent.type === "string" ? parent : drawnParent(parent);
}

/** The flattened style of the one `Text` that draws exactly these words. */
function styleOf(tree: ReactTestRenderer, words: string) {
  const [node] = tree.root.findAll(
    (candidate) =>
      (candidate.type as unknown) === "Text" &&
      candidate.children
        .filter((child) => typeof child === "string")
        .join("") === words,
  );
  if (!node) throw new Error(`nothing draws "${words}"`);
  return flatStyle(node.props.style) as Record<string, unknown>;
}

/**
 * One message's words and its name line on the phone (#6851, step 4a2):
 * web's formatting from the shared rules, chat links kept in the app, the
 * role mark and the Holiday season's flair.
 */
describe("a message on the phone, in the new look", () => {
  let tree: ReactTestRenderer | undefined;
  /** Whether the conversation draws a chat background behind the row. */
  let overBackground = false;
  const draw = (
    row: ChatMessage,
    over: Partial<RowKit> = {},
    startsRun = true,
    endsRun = true,
  ) => {
    act(() => {
      tree = create(
        <OnBackground.Provider value={overBackground}>
          <MentionChipTargetsContext.Provider
            value={{ members: [], roleNames: ["Treasurer"] }}
          >
            <MessageRow
              message={row}
              startsRun={startsRun}
              endsRun={endsRun}
              tombstone={false}
              kit={kit(over)}
            />
          </MentionChipTargetsContext.Provider>
        </OnBackground.Provider>,
      );
    });
    return tree!;
  };
  beforeEach(() => {
    state.opened = [];
    state.task = undefined;
    state.resolved = {};
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const rowStyle = (drawn: ReactTestRenderer) =>
    flatStyle(
      drawn.root.findAll(
        (node) =>
          node.props.testID === "message-frame.row" && !!node.props.style,
      )[0]!.props.style,
    ) as Record<string, unknown>;

  it("tints a message that mentions the viewer, and says so (#7581)", () => {
    const pinged = (tree: ReactTestRenderer) =>
      rowStyle(tree).borderLeftWidth !== undefined;
    const label = (tree: ReactTestRenderer) =>
      JSON.stringify(tree.toJSON()).includes("Mentions you");
    // A direct @mention, and an @everyone the server expanded to ids.
    for (const mentions of [["u2"], ["u1", "u2", "u3"]]) {
      const drawn = draw(message("hey @Riley", { mentions }));
      expect(pinged(drawn)).toBe(true);
      expect(label(drawn)).toBe(true);
    }
    // Someone else's mention, and a deleted message, stay plain.
    expect(pinged(draw(message("hey @Sam", { mentions: ["u3"] })))).toBe(false);
    const deleted = draw(message("", { mentions: ["u2"], is_deleted: true }));
    expect(pinged(deleted)).toBe(false);
    expect(label(deleted)).toBe(false);
  });

  it("says why and offers only Delete when its module is off (#5448)", () => {
    const reason =
      "Polls are turned off for your chapter right now. An officer can turn them back on.";
    const flat = JSON.stringify(
      draw(
        message("Formal venue?", {
          sender_id: "u2",
          _status: "failed",
          _error: reason,
          _final: true,
        }),
      ).toJSON(),
    );
    expect(flat).toContain(reason);
    expect(flat).not.toContain('"Retry"');
    expect(flat).toContain('"Delete"');
  });

  it("says what a form saved when its card didn't post, with no Retry or Delete (#8592)", () => {
    const line = "Task created. Its card didn't post, so don't send it again.";
    const flat = JSON.stringify(
      draw(
        message("Creating task…", {
          sender_id: "u2",
          kind: "loading",
          _status: "recorded",
          _error: line,
        }),
      ).toJSON(),
    );
    expect(flat).toContain(line);
    expect(flat).not.toContain('"Retry"');
    expect(flat).not.toContain('"Delete"');
  });

  it("offers Retry and Delete under Not sent on any other failure", () => {
    const flat = JSON.stringify(
      draw(
        message("Formal venue?", {
          sender_id: "u2",
          _status: "failed",
          _error: "Offline",
        }),
      ).toJSON(),
    );
    expect(flat).toContain('"Not sent"');
    expect(flat).toContain('"Retry"');
    expect(flat).toContain('"Delete"');
  });

  it("gives Retry and Delete a touch 44 tall whose reaches don't meet (#6939)", () => {
    const drawn = draw(
      message("Formal venue?", {
        sender_id: "u2",
        _status: "failed",
        _error: "Offline",
      }),
    );
    const buttons = drawn.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        [MESSAGE_WORDS.retry, MESSAGE_WORDS.discard].includes(
          node.props.accessibilityLabel,
        ),
    );
    expect(buttons).toHaveLength(2);
    const gap = flatStyle(drawnParent(buttons[0]!).props.style)
      .columnGap as number;
    for (const button of buttons) {
      const words = button.findAll(
        (node) => (node.type as unknown) === "Text",
      )[0]!;
      const line = flatStyle(words.props.style).lineHeight as number;
      const reach = button.props.hitSlop as {
        top: number;
        bottom: number;
        left: number;
        right: number;
      };
      expect(line + reach.top + reach.bottom).toBeGreaterThanOrEqual(44);
      // Sideways, the two reaches together stay inside the gap between.
      expect(reach.left + reach.right).toBeLessThanOrEqual(gap);
    }
  });

  it("draws bold, italic and both together in the face that carries them", () => {
    const drawn = draw(message("**loud** *slanted* ***both*** plain"));
    expect(styleOf(drawn, "loud").fontFamily).toBe(font.bold);
    expect(styleOf(drawn, "slanted").fontFamily).toBe(italicFont.regular);
    expect(styleOf(drawn, "both").fontFamily).toBe(italicFont.bold);
    expect(screenText(drawn)).not.toContain("*");
  });

  it("draws code in the platform's monospace on its fill, and never formats inside it", () => {
    const drawn = draw(message("run `npm **test**` first"));
    const code = styleOf(drawn, "npm **test**");
    expect(code.fontFamily).toBe(monoFont);
    expect(code.backgroundColor).toBe(color.fillActive);
  });

  it("draws a typed title semibold, on a line of its own", () => {
    const drawn = draw(message("# Rides\nWho is driving?"));
    expect(styleOf(drawn, "Rides").fontFamily).toBe(font.semibold);
    expect(screenText(drawn)).toContain("Who is driving?");
    expect(screenText(drawn)).not.toContain("#");
  });

  it("keeps a line underlined with dashes as words: only a typed # is a title", () => {
    const drawn = draw(message("Score\n---\nnext"));
    const semibold = drawn.root.findAll(
      (node) =>
        (node.type as unknown) === "Text" &&
        flatStyle(node.props.style).fontFamily === font.semibold,
    );
    // The sender's name is the only semibold on the row.
    expect(semibold).toHaveLength(1);
    expect(screenText(drawn)).toContain("Score");
  });

  it("draws a body nested too deep to parse safely as the words typed", () => {
    const deep = `${"> ".repeat(200)}**still here**`;
    const drawn = draw(message(deep));
    expect(screenText(drawn)).toContain("**still here**");
    expect(
      drawn.root.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.children.length === 1 &&
          node.children[0] === "still here",
      ),
    ).toEqual([]);
  });

  it("reads the words to a screen reader as they are drawn, without their marks", () => {
    const drawn = draw(
      message(`**Dues** due _Friday_, see ${taskMentionToken(TASK_ID)}`),
    );
    const label = drawn.root.findAllByProps({ accessible: true })[0]!.props
      .accessibilityLabel as string;
    expect(label).toContain(
      `Dues due Friday, see ${TASK_MENTION_HIDDEN_LABEL}`,
    );
    expect(label).not.toContain("*");
    expect(label).not.toContain("http");
  });

  it("draws each emoji in the words as its Noto image, at a typed title's size too, and never in code", () => {
    const drawn = draw(message("# Win 🏆\nnice 🎉 **👍🏽** `🙂`"));
    const drawnImages = drawn.root.findAllByType("ExpoImage" as never);
    expect(drawnImages.map((image) => image.props.source)).toEqual(
      ["🏆", "🎉", "👍🏽"].map(emojiImageUrl),
    );
    const widths = drawnImages.map(
      (image) => flatStyle(image.props.style).width as number,
    );
    expect(widths[0]).toBeGreaterThan(widths[1]);
    expect(styleOf(drawn, "🙂").fontFamily).toBe(monoFont);
    // The row is still named with the characters themselves.
    const label = drawn.root.findAllByProps({ accessible: true })[0]!.props
      .accessibilityLabel as string;
    expect(label).toContain("Win 🏆 nice 🎉 👍🏽 🙂");
  });

  it("says a sender's job and whole chapter name, which it draws as letters", () => {
    const drawn = draw(message("Dues are set"), {
      authorOf: () => ({
        name: "Kai Brooks",
        src: null,
        tint: null,
        roleColor: null,
        flair: true,
        tag: {
          chapter: { name: "Beta Test", mark_text: "ΒΤ", color: "#1F4E79" },
          role: "President",
        },
      }),
    });
    const lines = screenText(drawn);
    expect(lines).toContain("ΒΤ");
    expect(lines).toContain("President");
    expect(
      drawn.root.findAllByProps({ accessible: true })[0]!.props
        .accessibilityLabel,
    ).toMatch(/^Kai Brooks, President, Beta Test, .*Dues are set/);
  });

  it("links a bare address and a named one, in the chapter's colour", () => {
    const drawn = draw(
      message(
        "see https://example.com/a and [the form](https://example.com/b)",
      ),
    );
    const links = drawn.root.findAllByProps({ accessibilityRole: "link" });
    expect(links).toHaveLength(2);
    expect(styleOf(drawn, "the form").color).toBe(accent.text);
    act(() => links[0]!.props.onPress());
    act(() => links[1]!.props.onPress());
    expect(state.opened).toEqual([
      "https://example.com/a",
      "https://example.com/b",
    ]);
  });

  it("draws an unsafe link as plain words that open nothing", () => {
    const drawn = draw(
      message("[click me](javascript:alert(1)) or [this](x.test)"),
    );
    expect(drawn.root.findAllByProps({ accessibilityRole: "link" })).toEqual(
      [],
    );
    expect(screenText(drawn)).toContain("click me");
    expect(
      drawn.root.findAllByProps({ accessible: true })[0]!.props
        .accessibilityActions,
    ).toBeUndefined();
  });

  it("offers each link to a screen reader as an action on the row", () => {
    const drawn = draw(message("[the form](https://example.com/b)"));
    const row = drawn.root.findAllByProps({ accessible: true })[0]!;
    expect(row.props.accessibilityActions).toEqual([
      { name: "openLink:0", label: MESSAGE_WORDS.openLink("the form") },
    ]);
    act(() =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "openLink:0" },
      }),
    );
    expect(state.opened).toEqual(["https://example.com/b"]);
  });

  it("carries its thread's summary, which opens the thread by a tap or a screen reader's action", () => {
    const openThread = vi.fn();
    const asked = message("Who has the keys?", {
      thread: {
        reply_count: 3,
        last_reply_at: "2026-12-04T19:00:00Z",
        recent_sender_ids: ["u1", "u2"],
      },
    } as Partial<ChatMessage>);
    const drawn = draw(asked, {
      openThread,
      nameOf: (id) => `Name ${id}`,
      // Who answered wears their own photo (#7602).
      faceOf: (id) => ({
        name: `Name ${id}`,
        src: id === "u1" ? "https://cdn.test/u1.png" : null,
        tint: null,
      }),
    });
    expect(
      drawn.root
        .findAllByType(Face)
        .filter((face) => face.props.size === "small")
        .map((face) => face.props.src),
    ).toEqual(["https://cdn.test/u1.png", null]);
    expect(screenText(drawn)).toContain(MESSAGE_WORDS.replies(3));
    const summary = drawn.root.find(
      (node) => node.props.testID === "thread-summary.frame",
    );
    act(() => summary.props.onPress());
    expect(openThread).toHaveBeenCalledWith(asked);
    const row = drawn.root.findAllByProps({ accessible: true })[0]!;
    expect(row.props.accessibilityLabel).toContain(MESSAGE_WORDS.replies(3));
    expect(row.props.accessibilityActions).toEqual([
      { name: "open-thread", label: MESSAGE_WORDS.replies(3) },
    ]);
    act(() =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "open-thread" },
      }),
    );
    expect(openThread).toHaveBeenCalledTimes(2);
  });

  describe("its time (Paul, 2026-12-21)", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 11, 21, 15, 0));
    });
    afterEach(() => vi.useRealTimers());
    const sentAt = (day: number) =>
      new Date(2026, 11, day, 14, 0).toISOString();

    it("keeps its minutes on the hour, and names the day before today", () => {
      const today = draw(message("On the hour", { created_at: sentAt(21) }));
      expect(screenText(today)).toMatch(/2:00\sPM/);
      expect(screenText(today)).not.toContain("Yesterday");
      const before = draw(message("A day back", { created_at: sentAt(20) }));
      expect(screenText(before)).toMatch(/Yesterday at 2:00\sPM/);
      const row = before.root.findAllByProps({ accessible: true })[0]!;
      expect(row.props.accessibilityLabel).toMatch(/Yesterday at 2:00\sPM/);
    });

    it("leads Compact with the clock alone, the day line naming the day", () => {
      const drawn = draw(message("Compact", { created_at: sentAt(20) }), {
        density: "compact",
      });
      expect(screenText(drawn)).toMatch(/2:00\sPM/);
      expect(screenText(drawn)).not.toContain("Yesterday at");
    });

    it("says the last reply's day under an older thread", () => {
      const drawn = draw(
        message("Who has the keys?", {
          created_at: sentAt(18),
          thread: {
            reply_count: 2,
            last_reply_at: sentAt(19),
            recent_sender_ids: ["u2"],
          },
        } as Partial<ChatMessage>),
        { openThread: vi.fn(), nameOf: (id) => `Name ${id}` },
      );
      expect(screenText(drawn)).toContain("Last reply Saturday");
      expect(screenText(drawn)).not.toContain("Last reply Saturday at");
    });
  });

  it("draws no summary under a blocked member's one line, so their thread can't be opened from it", () => {
    const openThread = vi.fn();
    const asked = message("Hidden words", {
      thread: { reply_count: 2, last_reply_at: null, recent_sender_ids: [] },
    } as Partial<ChatMessage>);
    act(() => {
      tree = create(
        <MessageRow
          message={asked}
          startsRun
          endsRun
          tombstone
          kit={kit({ openThread })}
        />,
      );
    });
    expect(
      tree!.root.findAll(
        (node) => node.props.testID === "thread-summary.frame",
      ),
    ).toHaveLength(0);
    const row = tree!.root.findAllByProps({ accessible: true })[0]!;
    expect(row.props.accessibilityLabel).not.toContain(
      MESSAGE_WORDS.replies(2),
    );
    expect(row.props.accessibilityActions).toBeUndefined();
  });

  it("draws no summary with no replies, or where threads aren't offered", () => {
    const thread = {
      thread: { reply_count: 2, last_reply_at: null, recent_sender_ids: [] },
    } as Partial<ChatMessage>;
    const none = (drawn: ReactTestRenderer) =>
      drawn.root.findAll(
        (node) => node.props.testID === "thread-summary.frame",
      );
    expect(none(draw(message("Alone"), { openThread: vi.fn() }))).toHaveLength(
      0,
    );
    expect(none(draw(message("Here", thread)))).toHaveLength(0);
    expect(
      none(draw(message("Here", thread), { openThread: null })),
    ).toHaveLength(0);
  });

  it("marks an `@` word only when it really pinged someone", () => {
    const pinged = draw(
      message("@Treasurer dues are in", { mentions: ["role:Treasurer"] }),
    );
    const mention = styleOf(pinged, "@Treasurer");
    expect(mention.color).toBe(accent.text);
    expect(mention.fontFamily).toBe(font.semibold);
    act(() => tree?.unmount());

    const plain = draw(message("@Treasurer dues are in", { mentions: [] }));
    expect(
      plain.root.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.children.length === 1 &&
          node.children[0] === "@Treasurer",
      ),
    ).toEqual([]);
    expect(screenText(plain)).toContain("@Treasurer dues are in");
  });

  it("chips a role picked by its id in the role's colour, by its name now, and takes no press (#7614)", () => {
    const ROLE = "6f1c2a40-1d2b-4c3d-8e4f-5a6b7c8d9e0f";
    act(() => {
      tree = create(
        <MentionChipTargetsContext.Provider
          value={{
            members: [],
            roleNames: ["Treasurer"],
            roles: [{ role_id: ROLE, name: "Treasurer", color: "#8FA8FF" }],
          }}
        >
          <MessageRow
            // The server's row, through `normalizeRow` as every read path
            // takes it, so a pick the normalized row dropped draws nothing.
            message={normalizeRow({
              id: "m1",
              client_message_id: "c1",
              channel_id: "ch1",
              sender_id: "u1",
              content: "@Old Board dues are in",
              created_at: "2026-12-04T18:00:00Z",
              mentions: [`role:${ROLE}`],
              metadata: {
                role_picks: [{ kind: "role", id: ROLE, label: "Old Board" }],
              },
            })}
            startsRun
            endsRun
            tombstone={false}
            kit={kit()}
          />
        </MentionChipTargetsContext.Provider>,
      );
    });
    // Renamed since: the chip reads the role's name now, in its colour.
    const chip = styleOf(tree!, "@Treasurer");
    expect(chip.color).toBe("#8FA8FF");
    const pressable = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.children[0] === "@Treasurer" &&
        typeof node.props.onPress === "function",
    );
    expect(pressable).toEqual([]);
  });

  it("draws a linked task as its title and facts, and 'a task' to a reader who can't see it", () => {
    state.task = {
      id: TASK_ID,
      state: "ok",
      title: "Book the bus",
      done: false,
      assignee_name: null,
      due_date: null,
      reminder_count: 0,
    };
    const shown = draw(message(`please ${taskMentionToken(TASK_ID)}`));
    expect(
      shown.root.findAllByProps({ testID: "record-pill.frame" }),
    ).not.toEqual([]);
    expect(screenText(shown)).toContain("Book the bus");
    expect(screenText(shown)).not.toContain("http");
    // A press opens the task's screen (#7007).
    state.opened = [];
    const [pill] = shown.root.findAllByProps({ testID: "record-pill.frame" });
    act(() => pill!.props.onPress());
    expect(state.opened).toEqual([recordMentionToken("task", TASK_ID)]);
    act(() => tree?.unmount());

    state.task = { id: TASK_ID, state: "hidden" };
    const hidden = draw(message(taskMentionToken(TASK_ID)));
    expect(screenText(hidden)).toContain(
      TASK_MENTION_HIDDEN_LABEL.replace(/ /g, "\u00a0"),
    );
    // "a task" opens nothing.
    expect(
      hidden.root.findAllByProps({ testID: "record-pill.frame" })[0]!.props
        .onPress,
    ).toBeUndefined();
  });

  it("draws a linked event and document as their names, and a neutral word to a reader who can't open them (#6843)", () => {
    const EVENT_ID = "33333333-3333-4333-8333-333333333333";
    const DOC_ID = "44444444-4444-4444-8444-444444444444";
    const words = `be at ${recordMentionToken("event", EVENT_ID)} and read ${recordMentionToken("document", DOC_ID)}`;
    state.resolved = {
      [EVENT_ID]: {
        key: `event:${EVENT_ID}`,
        state: "ok",
        title: "Risk committee meeting",
        date: "2026-12-08T19:00:00",
      },
      [DOC_ID]: {
        key: `document:${DOC_ID}`,
        state: "ok",
        title: "Risk management policy",
        date: null,
      },
    };
    const shown = draw(message(words));
    const read = screenText(shown);
    // Each nested `Text` is listed on its own line.
    expect(read).toContain(
      "Risk committee meeting\n\u00a0· Tuesday,\u00a0December\u00a08",
    );
    expect(read).toContain("Risk management policy\n\u00a0· Document");
    expect(read).not.toContain("http");
    // A pill opens where its address did as a plain link, by tap and as the
    // row's action, named by the kind's word since the body holds no name.
    const pills = shown.root.findAllByProps({ accessibilityRole: "link" });
    expect(pills.map((pill) => pill.children[0])).toEqual([
      "Risk committee meeting",
      "Risk management policy",
    ]);
    state.opened = [];
    act(() => pills[0]!.props.onPress());
    const row = shown.root.findAllByProps({ accessible: true })[0]!;
    expect(row.props.accessibilityActions).toEqual([
      { name: "openLink:0", label: MESSAGE_WORDS.openLink("an event") },
      { name: "openLink:1", label: MESSAGE_WORDS.openLink("a document") },
    ]);
    act(() =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "openLink:1" },
      }),
    );
    expect(state.opened).toEqual([
      recordMentionToken("event", EVENT_ID),
      recordMentionToken("document", DOC_ID),
    ]);
    act(() => tree?.unmount());

    state.resolved = {
      [EVENT_ID]: { key: "", state: "hidden" },
      [DOC_ID]: null,
    };
    const hiddenDrawn = draw(message(words));
    const hidden = screenText(hiddenDrawn);
    expect(hidden).toContain("an\u00a0event");
    expect(hidden).toContain("Removed\u00a0document");
    expect(hidden).not.toContain("http");
    // A record the reader can't open, or one that is gone, is no link to tap.
    expect(
      hiddenDrawn.root.findAllByProps({ accessibilityRole: "link" }),
    ).toEqual([]);
  });

  it("puts Edited after the words, and leaves no line for words that draw nothing", () => {
    const edited = draw(
      message("moved to 7", { edited_at: "2026-12-04T18:02:00Z" }),
    );
    expect(screenText(edited)).toContain(MESSAGE_WORDS.edited);
    act(() => tree?.unmount());

    const nothing = draw(message("---"), {}, false);
    expect(
      nothing.root.findAll((node) => (node.type as unknown) === "Text"),
    ).toEqual([]);
  });

  it("puts Edited on a line of its own under a message that ends in a code block", () => {
    const drawn = draw(
      message("```\nnpm test\n```", { edited_at: "2026-12-04T18:02:00Z" }),
    );
    const [words] = drawn.root.findAllByProps({
      testID: "message-words.words",
    });
    expect(drawnText(words!)).toBe(`npm test\n ${MESSAGE_WORDS.edited}`);
  });

  describe("over a chat background", () => {
    const at = formatMessageTime("2026-12-04T18:00:00Z");
    const over = (row: ChatMessage, kitOver: Partial<RowKit> = {}) => {
      overBackground = true;
      try {
        return draw(row, kitOver);
      } finally {
        overBackground = false;
      }
    };

    it("keeps its quiet words in the on-wash ink, on plain and over a background (#6909)", () => {
      for (const drawFor of [draw, over]) {
        const deleted = drawFor(message("**gone**", { is_deleted: true }));
        expect(styleOf(deleted, at).color).toBe(CONVERSATION_QUIET_INK);
        expect(styleOf(deleted, MESSAGE_WORDS.deleted).color).toBe(
          CONVERSATION_QUIET_INK,
        );
        const edited = drawFor(
          message("moved to 7", { edited_at: "2026-12-04T18:02:00Z" }),
        );
        expect(styleOf(edited, ` ${MESSAGE_WORDS.edited}`).color).toBe(
          CONVERSATION_QUIET_INK,
        );
      }
    });

    it("gives a task's pill an opaque fill, and keeps its see-through one on plain", () => {
      state.task = {
        id: TASK_ID,
        state: "ok",
        title: "Book the bus",
        done: false,
        assignee_name: null,
        due_date: null,
        reminder_count: 0,
      };
      const fillOf = (drawn: ReactTestRenderer) =>
        flatStyle(
          drawn.root.findAllByProps({ testID: "record-pill.frame" })[0]!.props
            .style,
        ).backgroundColor;
      const token = `please ${taskMentionToken(TASK_ID)}`;
      expect(fillOf(draw(message(token)))).toBe(color.fillActive);
      expect(fillOf(over(message(token)))).toBe(color.raised);
    });

    it("gives code an opaque fill, and keeps its see-through one on plain", () => {
      const fillOf = (tree: ReactTestRenderer) =>
        styleOf(tree, "npm ci").backgroundColor;
      expect(fillOf(draw(message("run `npm ci` first")))).toBe(
        color.fillActive,
      );
      expect(fillOf(over(message("run `npm ci` first")))).toBe(color.raised);
    });
  });

  it("keeps a deleted message's place as plain quiet words", () => {
    const drawn = draw(message("**gone**", { is_deleted: true }));
    expect(screenText(drawn)).toContain(MESSAGE_WORDS.deleted);
    expect(screenText(drawn)).not.toContain("gone");
  });

  it("marks the name with the sender's role colour, and leaves it plain without one", () => {
    const marked = draw(message("hi"), {
      authorOf: () => ({
        name: "Jordan Ellis",
        src: null,
        tint: null,
        roleColor: ROLE_COLOR,
        flair: true,
      }),
    });
    expect(styleOf(marked, "Jordan Ellis").color).toBe(ROLE_COLOR);
    act(() => tree?.unmount());
    expect(styleOf(draw(message("hi")), "Jordan Ellis").color).toBe(color.text);
  });

  it("draws the season's hat and holly only while the season is on", () => {
    const off = draw(message("hi"));
    expect(off.root.findAllByProps({ testID: "flair.hat" })).toEqual([]);
    expect(off.root.findAllByProps({ testID: "flair.mark" })).toEqual([]);
    act(() => tree?.unmount());

    const on = draw(message("hi"), { flair: { on: true, candles: null } });
    expect(on.root.findAllByProps({ testID: "flair.hat" })).not.toEqual([]);
    expect(on.root.findAllByProps({ testID: "flair.mark" })).not.toEqual([]);
  });

  it("draws that night's menorah in the holly's place during Hanukkah", () => {
    const shape = (candles: number | null) => {
      const drawn = draw(message("hi"), { flair: { on: true, candles } });
      const [mark] = drawn.root.findAllByProps({ testID: "flair.mark" });
      return mark!.findByType(Svg).props.viewBox;
    };
    const { width, height } = menorahGlyph(3).viewBox;
    expect(shape(3)).toBe(`0 0 ${width} ${height}`);
    expect(shape(null)).not.toBe(shape(3));
  });

  it("gives no flair to a post no member wrote, or to a row inside a run", () => {
    const system = draw(message("Jordan joined"), {
      flair: { on: true, candles: null },
      authorOf: () => ({
        name: "Frapp",
        src: null,
        tint: null,
        roleColor: null,
        flair: false,
      }),
    });
    expect(system.root.findAllByProps({ testID: "flair.hat" })).toEqual([]);
    expect(system.root.findAllByProps({ testID: "flair.mark" })).toEqual([]);
    act(() => tree?.unmount());

    const followOn = draw(
      message("and another"),
      { flair: { on: true, candles: null } },
      false,
    );
    expect(followOn.root.findAllByProps({ testID: "flair.hat" })).toEqual([]);
  });

  describe("in each density", () => {
    const styleOfNode = (node: { props: { style?: unknown } }) =>
      flatStyle(node.props.style) as Record<string, unknown>;
    /** The one `Text` that holds the words, with whatever leads them. */
    const bodyText = (drawn: ReactTestRenderer, words: string) =>
      drawn.root.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          drawnText(node).includes(words) &&
          (node.parent?.type as unknown) !== "Text",
      );

    it("names the three densities as Settings does", () => {
      expect(CHAT_DENSITY_OPTIONS.map((option) => option.label)).toEqual([
        "Cozy",
        "Compact",
        "Bubbles",
      ]);
    });

    it("draws Cozy with the face, and the name and time on a line over the words", () => {
      const drawn = draw(message("Count me in"), { density: "cozy" });
      expect(drawn.root.findAllByType(Face)).toHaveLength(1);
      expect(styleOf(drawn, "Jordan Ellis").color).toBe(color.text);
      expect(bubblesOf(drawn.root, "theirs")).toHaveLength(0);
      expect(rowStyle(drawn).marginTop).toBe(space[2]);
    });

    it("draws Compact with no face: the time and name lead the words' first line", () => {
      const drawn = draw(message("Count me in"), {
        density: "compact",
        authorOf: () => ({
          name: "Jordan Ellis",
          src: null,
          tint: null,
          roleColor: ROLE_COLOR,
          flair: true,
        }),
      });
      expect(drawn.root.findAllByType(Face)).toHaveLength(0);
      const [body] = bodyText(drawn, "Count me in");
      const words = drawnText(body!);
      expect(words.indexOf("Jordan Ellis")).toBeGreaterThan(-1);
      expect(words.indexOf("Jordan Ellis")).toBeLessThan(
        words.indexOf("Count me in"),
      );
      // The role mark holds in Compact, on a name one step above the words
      // at 700.
      const nameStyle = styleOf(drawn, "Jordan Ellis");
      expect(nameStyle.color).toBe(ROLE_COLOR);
      expect(nameStyle.fontSize).toBe(text("title").fontSize);
      expect(nameStyle.fontFamily).toBe(font.bold);
      expect(rowStyle(drawn).marginTop).toBe(space[1]);
    });

    it("keeps the season's flair after Compact's leading name", () => {
      const drawn = draw(message("Count me in"), {
        density: "compact",
        flair: { on: true, candles: null },
      });
      const [holly] = drawn.root.findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          node.props.testID === "flair.mark",
      );
      expect(holly).toBeDefined();
      // Inside the words' Text, a view needs both its sides set.
      const sized = styleOfNode(holly!);
      expect(sized.height).toBeGreaterThan(0);
      expect(sized.width).toBeGreaterThan(0);
    });

    it("puts Compact's lead on a line of its own over a message that opens with a code block", () => {
      const drawn = draw(message("```\nnpm ci\n```"), { density: "compact" });
      const [body] = bodyText(drawn, "npm ci");
      expect(drawnText(body!)).toMatch(/Jordan Ellis \nnpm ci$/);
    });

    it("draws a follow-on in Compact as the words alone", () => {
      const drawn = draw(message("Count me in"), { density: "compact" }, false);
      expect(screenText(drawn)).not.toContain("Jordan Ellis");
      expect(rowStyle(drawn).marginTop).toBeUndefined();
    });

    it("draws another member's Bubbles on the left, raised with its edge, the face beside the stack's last", () => {
      const last = draw(message("Count me in"), { density: "bubbles" });
      const [theirs] = bubblesOf(last.root, "theirs");
      expect(theirs).toBeDefined();
      expect(styleOfNode(theirs!).backgroundColor).toBe(color.raised);
      expect(styleOfNode(theirs!).borderColor).toBe(color.line);
      expect(last.root.findAllByType(Face)).toHaveLength(1);
      expect(screenText(last)).toContain("Jordan Ellis");
      // A stack starts 16 below the row above: all margin, no padding.
      expect(rowStyle(last).marginTop).toBe(space[4]);
      expect(rowStyle(last).paddingVertical).toBe(0);

      // The first of a longer stack: name above, no face yet, bottom tucked.
      const first = draw(
        message("Count me in"),
        { density: "bubbles" },
        true,
        false,
      );
      expect(first.root.findAllByType(Face)).toHaveLength(0);
      const firstCorners = styleOfNode(bubblesOf(first.root, "theirs")[0]!);
      expect(firstCorners.borderRadius).toBe(radius.bubble);
      expect(firstCorners.borderTopLeftRadius).toBeUndefined();
      expect(firstCorners.borderBottomLeftRadius).toBe(radius.bubbleTucked);
    });

    it("stacks a follow-on bubble 2 under the one above, tucked on the speaker's side", () => {
      const drawn = draw(
        message("Count me in"),
        { density: "bubbles" },
        false,
        false,
      );
      expect(screenText(drawn)).not.toContain("Jordan Ellis");
      const corners = styleOfNode(bubblesOf(drawn.root, "theirs")[0]!);
      expect(corners.borderTopLeftRadius).toBe(radius.bubbleTucked);
      expect(corners.borderBottomLeftRadius).toBe(radius.bubbleTucked);
      expect(rowStyle(drawn).marginTop).toBe(space[0.5]);
      expect(rowStyle(drawn).paddingVertical).toBe(0);
    });

    it("tucks the viewer's own stack on the right", () => {
      const drawn = draw(
        message("Count me in"),
        { density: "bubbles", viewerId: "u1" },
        false,
        false,
      );
      const corners = styleOfNode(bubblesOf(drawn.root, "own")[0]!);
      expect(corners.borderTopRightRadius).toBe(radius.bubbleTucked);
      expect(corners.borderBottomRightRadius).toBe(radius.bubbleTucked);
      expect(corners.borderTopLeftRadius).toBeUndefined();
    });

    it("dims the viewer's bubble, not its row, while it is on its way", () => {
      const drawn = draw(message("Count me in", { _status: "pending" }), {
        density: "bubbles",
        viewerId: "u1",
      });
      expect(styleOfNode(bubblesOf(drawn.root, "own")[0]!).opacity).toBe(
        opacity.inFlight,
      );
      expect(rowStyle(drawn).opacity).toBeUndefined();
    });

    it("paints a mention on the viewer's own bubble as an opaque pair", () => {
      const drawn = draw(
        message("@Treasurer dues", {
          mentions: ["role:Treasurer"],
        } as Partial<ChatMessage>),
        { density: "bubbles", viewerId: "u1" },
      );
      const chip = styleOf(drawn, "@Treasurer");
      expect(chip.backgroundColor).toBe(color.raised);
      expect(chip.color).toBe(accent.text);
    });

    it("draws the viewer's own Bubbles on the right in the chapter's colour, with the time alone above", () => {
      const drawn = draw(
        message("Driving at [six](https://example.com) `sharp`"),
        { density: "bubbles", viewerId: "u1" },
      );
      const [own] = bubblesOf(drawn.root, "own");
      expect(own).toBeDefined();
      expect(styleOfNode(own!).backgroundColor).toBe(accent.primary);
      expect(styleOfNode(own!).borderRadius).toBe(radius.bubble);
      expect(styleOfNode(own!).borderTopRightRadius).toBeUndefined();
      // No name and no face for the viewer's own; the time stays.
      expect(screenText(drawn)).not.toContain("Jordan Ellis");
      expect(screenText(drawn)).toContain(
        formatMessageTime("2026-12-04T18:00:00Z"),
      );
      expect(drawn.root.findAllByType(Face)).toHaveLength(0);
      // The words, and a link in them, take the accent's own text colour; code
      // paints an opaque pair.
      const [body] = bodyText(drawn, "Driving at ");
      expect(styleOfNode(body!).color).toBe(accent.onPrimary);
      const link = styleOf(drawn, "six");
      expect(link.color).toBe(accent.onPrimary);
      expect(link.textDecorationLine).toBe("underline");
      expect(styleOf(drawn, "sharp").backgroundColor).toBe(color.raised);
    });

    it("keeps the sender's role colour and the season's flair on a Bubbles name", () => {
      const drawn = draw(message("Count me in"), {
        density: "bubbles",
        flair: { on: true, candles: null },
        authorOf: () => ({
          name: "Jordan Ellis",
          src: null,
          tint: null,
          roleColor: ROLE_COLOR,
          flair: true,
        }),
      });
      expect(styleOf(drawn, "Jordan Ellis").color).toBe(ROLE_COLOR);
      expect(
        drawn.root.findAllByProps({ testID: "flair.mark" }),
      ).not.toHaveLength(0);
      // The hat rides the face's own box, which sits at the gutter's foot,
      // so it stays on the face rather than at the gutter's top.
      const [hat] = drawn.root.findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          node.props.testID === "flair.hat",
      );
      let box = hat!.parent;
      while (box && box.props.testID !== "sender-face") box = box.parent;
      expect(box).toBeTruthy();
      expect(box!.findAllByType(Face)).toHaveLength(1);
    });
  });
  /** #6735 step e1: the reactions under a message, in Noto. */
  describe("its reactions", () => {
    const chipsOf = (drawn: ReactTestRenderer) =>
      drawn.root.findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.testID === "reaction-chip.chip" &&
          node.props.accessibilityLabel !== MESSAGE_MENU_WORDS.react,
      );
    const reacted = {
      "reaction:👍": ["u1", "u3"],
      "reaction:🎉": ["u2"],
      "reaction:🔥": [],
    };

    it("draws a chip only for an emoji someone holds, each in Noto with its count", () => {
      const drawn = draw(message("Dues are in", { reactions: reacted }));
      const chips = chipsOf(drawn);
      expect(chips.map((chip) => chip.props.accessibilityLabel)).toEqual([
        MESSAGE_WORDS.reactedWith(2, "👍"),
        MESSAGE_WORDS.reactedWith(1, "🎉"),
      ]);
      const images = drawn.root
        .findByProps({ testID: "reaction-chip.row" })
        .findAllByType("ExpoImage" as never);
      expect(images.map((image) => image.props.source)).toEqual(
        ["👍", "🎉"].map(emojiImageUrl),
      );
      expect(
        chips.map((chip) =>
          chip
            .findAll((node) => (node.type as unknown) === "Text")
            .flatMap((node) => node.children)
            .filter((child) => typeof child === "string")
            .join(""),
        ),
      ).toEqual(["2", "1"]);
    });

    it("draws a Discord message's reactions as totals, with nothing to press, and reads them", () => {
      const drawn = draw(
        message("Dues are in", {
          kind: "imported",
          payload: {
            reactions: [
              { emoji: "👍", name: null, count: 3 },
              { emoji: "pepe_laugh", name: "pepe_laugh", count: 2 },
            ],
          },
        } as never),
      );
      const said = [
        MESSAGE_WORDS.importedReaction(3, "👍"),
        MESSAGE_WORDS.importedReaction(2, ":pepe_laugh:"),
      ];
      expect(chipsOf(drawn)).toEqual([]);
      const totals = drawn.root.findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          node.props.testID === "reaction-chip.chip",
      );
      expect(totals.map((total) => total.props.accessibilityLabel)).toEqual(
        said,
      );
      const whole = drawn.root.findAllByProps({ accessible: true })[0]!;
      for (const words of said)
        expect(whole.props.accessibilityLabel).toContain(words);
    });

    it("marks the member's own reaction and hands every tap to the screen's toggle", () => {
      const toggleReaction = vi.fn();
      const row = message("Dues are in", { reactions: reacted });
      const drawn = draw(row, { toggleReaction });
      const [theirs, mine] = chipsOf(drawn);
      expect(theirs!.props.accessibilityState.selected).toBe(false);
      expect(mine!.props.accessibilityState.selected).toBe(true);
      act(() => theirs!.props.onPress());
      act(() => mine!.props.onPress());
      expect(toggleReaction.mock.calls).toEqual([
        [row, "👍"],
        [row, "🎉"],
      ]);
    });

    it("reads the reactions in the row's label, and offers each as an action on it", () => {
      const toggleReaction = vi.fn();
      const row = message("Dues are in", { reactions: reacted });
      const drawn = draw(row, { toggleReaction });
      const whole = drawn.root.findAllByProps({ accessible: true })[0]!;
      expect(whole.props.accessibilityLabel).toContain(
        MESSAGE_WORDS.reactedWith(2, "👍"),
      );
      const names = (
        whole.props.accessibilityActions as { name: string; label: string }[]
      ).map((action) => action.label);
      expect(names).toEqual([
        MESSAGE_WORDS.reactedWith(2, "👍"),
        MESSAGE_WORDS.reactedWith(1, "🎉"),
      ]);
      act(() =>
        whole.props.onAccessibilityAction({
          nativeEvent: { actionName: "reaction:1" },
        }),
      );
      expect(toggleReaction).toHaveBeenCalledWith(row, "🎉");
    });

    it("holds the chips still where the member can't react, or the message isn't sent yet", () => {
      const refused = draw(message("Dues", { reactions: reacted }), {
        canReact: false,
      });
      expect(chipsOf(refused).every((chip) => chip.props.disabled)).toBe(true);
      expect(
        refused.root.findAllByProps({ accessible: true })[0]!.props
          .accessibilityActions,
      ).toBeUndefined();
      const pending = draw(
        message("Dues", { reactions: reacted, _status: "pending" }),
      );
      expect(chipsOf(pending).every((chip) => chip.props.disabled)).toBe(true);
    });

    it("draws none on a deleted message", () => {
      const drawn = draw(
        message("gone", { reactions: reacted, is_deleted: true }),
      );
      expect(chipsOf(drawn)).toHaveLength(0);
    });

    it("never draws a blocked member's reaction, and only the viewer's own while the list loads", () => {
      const blocked = draw(message("Dues", { reactions: reacted }), {
        blockState: { ...READY_NO_BLOCKS, ids: new Set(["u3"]) },
      });
      expect(
        chipsOf(blocked).map((chip) => chip.props.accessibilityLabel),
      ).toEqual([
        MESSAGE_WORDS.reactedWith(1, "👍"),
        MESSAGE_WORDS.reactedWith(1, "🎉"),
      ]);
      const loading = draw(message("Dues", { reactions: reacted }), {
        blockState: { ...READY_NO_BLOCKS, status: "loading" },
      });
      expect(
        chipsOf(loading).map((chip) => chip.props.accessibilityLabel),
      ).toEqual([MESSAGE_WORDS.reactedWith(1, "🎉")]);
      // The chip that waits holds its place, so the rows under it stay put.
      expect(
        loading.root.findAll(
          (node) =>
            node.props.testID === "skeleton.control" &&
            typeof node.type === "string",
        ),
      ).toHaveLength(1);
    });

    it("shows who reacted on a long-press, and as an action on the row, where the screen hosts the sheet", () => {
      const seeReactions = vi.fn();
      act(() => {
        tree = create(
          <SeeReactionsContext.Provider value={seeReactions}>
            <MessageRow
              message={message("Dues", { reactions: reacted })}
              startsRun
              endsRun
              tombstone={false}
              kit={kit()}
            />
          </SeeReactionsContext.Provider>,
        );
      });
      const [first, second] = chipsOf(tree!);
      act(() => second!.props.onLongPress());
      expect(seeReactions).toHaveBeenLastCalledWith("m1", "reaction:🎉");
      const whole = tree!.root.findAllByProps({ accessible: true })[0]!;
      const labels = (
        whole.props.accessibilityActions as { name: string; label: string }[]
      ).map((action) => action.label);
      expect(labels).toContain(SEE_WHO_REACTED_A11Y_LABEL);
      act(() =>
        whole.props.onAccessibilityAction({
          nativeEvent: { actionName: "see-reactions" },
        }),
      );
      expect(seeReactions).toHaveBeenLastCalledWith("m1", "reaction:👍");
      expect(first!.props.onLongPress).toBeTypeOf("function");
    });

    it("has no long-press, and no who-reacted action, where no screen hosts the sheet", () => {
      const drawn = draw(message("Dues", { reactions: reacted }));
      expect(chipsOf(drawn)[0]!.props.onLongPress).toBeUndefined();
      const labels = (
        drawn.root.findAllByProps({ accessible: true })[0]!.props
          .accessibilityActions as { label: string }[]
      ).map((action) => action.label);
      expect(labels).not.toContain(SEE_WHO_REACTED_A11Y_LABEL);
    });

    describe("the + after the chips (#6967)", () => {
      const addOf = (drawn: ReactTestRenderer) =>
        drawn.root.findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            node.props.accessibilityLabel === MESSAGE_MENU_WORDS.react,
        );
      const drawPicking = (
        row: ChatMessage,
        over: Partial<RowKit> = {},
        seeReactions: ((id: string, action: string) => void) | null = null,
      ) => {
        const pickReaction = vi.fn();
        act(() => {
          tree = create(
            <SeeReactionsContext.Provider value={seeReactions}>
              <PickReactionContext.Provider value={pickReaction}>
                <MessageRow
                  message={row}
                  startsRun
                  endsRun
                  tombstone={false}
                  kit={kit(over)}
                />
              </PickReactionContext.Provider>
            </SeeReactionsContext.Provider>,
          );
        });
        return { drawn: tree!, pickReaction };
      };

      it("ends the chips with a +, named Add a reaction, that opens the picker on this message", () => {
        const { drawn, pickReaction } = drawPicking(
          message("Dues", { reactions: reacted }),
        );
        const chips = drawn.root
          .findByProps({ testID: "reaction-chip.row" })
          .findAll(
            (node) =>
              (node.type as unknown) === "Pressable" &&
              typeof node.props.testID === "string",
          )
          .map((node) => node.props.accessibilityLabel);
        expect(chips).toEqual([
          MESSAGE_WORDS.reactedWith(2, "👍"),
          MESSAGE_WORDS.reactedWith(1, "🎉"),
          MESSAGE_MENU_WORDS.react,
        ]);
        const [add] = addOf(drawn);
        expect(add!.props.accessibilityLabel).toBe(MESSAGE_MENU_WORDS.react);
        expect(add!.props.accessibilityRole).toBe("button");
        act(() => add!.props.onPress());
        expect(pickReaction).toHaveBeenCalledWith("m1");
      });

      it("ends a Discord message's totals with it too, which are nothing to press", () => {
        const { drawn } = drawPicking(
          message("Dues", {
            kind: "imported",
            payload: { reactions: [{ emoji: "👍", name: null, count: 3 }] },
          } as never),
        );
        expect(chipsOf(drawn)).toEqual([]);
        expect(addOf(drawn)).toHaveLength(1);
      });

      it("offers the + as an action on the row, since the row is one element to a screen reader", () => {
        const { drawn, pickReaction } = drawPicking(
          message("Dues", { reactions: reacted }),
        );
        const whole = drawn.root.findAllByProps({ accessible: true })[0]!;
        const labels = (
          whole.props.accessibilityActions as { label: string }[]
        ).map((action) => action.label);
        expect(labels).toContain(MESSAGE_MENU_WORDS.react);
        act(() =>
          whole.props.onAccessibilityAction({
            nativeEvent: { actionName: "pick-reaction" },
          }),
        );
        expect(pickReaction).toHaveBeenCalledWith("m1");
      });

      it("leaves the + out where the member can't react, and the chips still show who reacted", () => {
        const seeReactions = vi.fn();
        const { drawn } = drawPicking(
          message("Dues", { reactions: reacted }),
          { canReact: false },
          seeReactions,
        );
        expect(addOf(drawn)).toHaveLength(0);
        const [chip] = chipsOf(drawn);
        // Lesson 100: a disabled Pressable drops its long-press too.
        expect(chip!.props.disabled).toBeFalsy();
        act(() => chip!.props.onLongPress());
        expect(seeReactions).toHaveBeenCalledWith("m1", "reaction:👍");
      });

      it("leaves the + out on a message not sent yet, or with no reactions", () => {
        const pending = drawPicking(
          message("Dues", { reactions: reacted, _status: "pending" }),
        );
        expect(addOf(pending.drawn)).toHaveLength(0);
        const bare = drawPicking(message("Dues"));
        expect(addOf(bare.drawn)).toHaveLength(0);
        // Nor as an action on the row, for a screen reader.
        const labels = (
          (bare.drawn.root.findAllByProps({ accessible: true })[0]!.props
            .accessibilityActions ?? []) as { label: string }[]
        ).map((action) => action.label);
        expect(labels).not.toContain(MESSAGE_MENU_WORDS.react);
      });

      it("leaves the + out where no screen hosts the picker", () => {
        const drawn = draw(message("Dues", { reactions: reacted }));
        expect(addOf(drawn)).toHaveLength(0);
        const labels = (
          drawn.root.findAllByProps({ accessible: true })[0]!.props
            .accessibilityActions as { label: string }[]
        ).map((action) => action.label);
        expect(labels).not.toContain(MESSAGE_MENU_WORDS.react);
      });
    });

    it("toggles a reaction from the row's actions on a message that also has a link", () => {
      const toggleReaction = vi.fn();
      const row = message("see https://frapp.live", { reactions: reacted });
      const drawn = draw(row, { toggleReaction });
      const whole = drawn.root.findAllByProps({ accessible: true })[0]!;
      act(() =>
        whole.props.onAccessibilityAction({
          nativeEvent: { actionName: "reaction:0" },
        }),
      );
      expect(toggleReaction).toHaveBeenCalledWith(row, "👍");
      expect(state.opened).toEqual([]);
    });

    it("lines a wrapped row of chips up on the speaker's side under the viewer's own bubble", () => {
      const style = (drawn: ReactTestRenderer) =>
        flatStyle(
          drawn.root.findByProps({ testID: "reaction-chip.row" }).props.style,
        ) as Record<string, unknown>;
      const mine = draw(
        message("Dues", { reactions: reacted, sender_id: "u2" }),
        { density: "bubbles" },
      );
      expect(style(mine).justifyContent).toBe("flex-end");
      const theirs = draw(message("Dues", { reactions: reacted }), {
        density: "bubbles",
      });
      expect(style(theirs).justifyContent).toBeUndefined();
    });

    it("overlaps the bubble's lower corner by 8 on the speaker's side in Bubbles (#8029)", () => {
      const flat = (node: { props: { style?: unknown } }) =>
        flatStyle(node.props.style) as Record<string, unknown>;
      for (const sender of ["u1", "u2"]) {
        const own = sender === "u2";
        const drawn = draw(
          message("Dues", { reactions: reacted, sender_id: sender }),
          { density: "bubbles" },
        );
        const bubble = bubblesOf(drawn.root, own ? "own" : "theirs")[0]!;
        // Not inside the bubble: after it, pulled up over its foot.
        expect(
          bubble.findAllByProps({ testID: "reaction-chip.row" }),
        ).toHaveLength(0);
        const chips = flat(
          drawn.root.findByProps({ testID: "reaction-chip.row" }),
        );
        expect(chips.marginTop).toBe(-8);
        expect(chips.justifyContent).toBe(own ? "flex-end" : undefined);
        // The bubble makes room under its words for the chips' 8.
        expect(flat(bubble).paddingBottom).toBe(space[1.5] + 8);
        expect(chipsOf(drawn)).toHaveLength(2);
      }
    });

    it("sits under the words, not over them, in Cozy", () => {
      const drawn = draw(message("Dues", { reactions: reacted }));
      const style = flatStyle(
        drawn.root.findByProps({ testID: "reaction-chip.row" }).props.style,
      ) as Record<string, unknown>;
      expect(style.marginTop).toBe(space[1.5]);
    });
  });
});

/** What today's chat draws around a row's words, ported (#7590). */
describe("the hint under the viewer's own message (#7870)", () => {
  let tree: ReactTestRenderer | undefined;
  const draw = (row: ChatMessage, hints: boolean) => {
    act(() => {
      tree = create(
        <MessageRow
          message={row}
          startsRun
          endsRun
          tombstone={false}
          kit={kit()}
          hints={hints}
        />,
      );
    });
    return tree!;
  };
  const hints = (drawn: ReactTestRenderer) =>
    drawn.root.findAll((node) => node.props.testID === "hint-under");
  beforeEach(() => seedChatHintForTest("m1", HINT));
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    resetChatHintsForTest();
  });

  it("goes under the viewer's own row in the channel's timeline", () => {
    const under = hints(
      draw(message("dinner friday at 7", { sender_id: "u2" }), true),
    );
    expect(under).toHaveLength(1);
    expect(under[0]!.props.children).toBe("m1");
  });

  it.each([{ edited_at: "2026-12-04T18:05:00Z" }, { is_deleted: true }])(
    "goes once the message is no longer what it read: %o",
    (since) => {
      const row = message("dinner friday at 8", { sender_id: "u2", ...since });
      expect(hints(draw(row, true))).toHaveLength(0);
    },
  );

  it("goes under no one else's row, and not where hints are off", () => {
    expect(hints(draw(message("dinner friday at 7"), true))).toHaveLength(0);
    act(() => tree?.unmount());
    expect(
      hints(draw(message("dinner friday at 7", { sender_id: "u2" }), false)),
    ).toHaveLength(0);
  });
});

describe("what today's phone chat draws on a row", () => {
  let tree: ReactTestRenderer | undefined;
  const draw = (row: ChatMessage, over: Partial<RowKit> = {}) => {
    act(() => {
      tree = create(
        <MentionChipTargetsContext.Provider
          value={{ members: [], roleNames: ["Treasurer"] }}
        >
          <MessageRow
            message={row}
            startsRun
            endsRun
            tombstone={false}
            kit={kit(over)}
          />
        </MentionChipTargetsContext.Provider>,
      );
    });
    return tree!;
  };
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const byTestId = (id: string) =>
    tree!.root.findAll((node) => node.props.testID === id);

  it("draws a forwarded copy as its card", () => {
    draw(
      message("", {
        forwarded_from: {
          message_id: "orig",
          channel_id: "c2",
          sender_id: "u4",
          author_name: null,
          content: "Formal tickets are live",
          gif: null,
          attachment_count: 1,
          created_at: "2026-12-02T18:00:00Z",
          deleted: false,
          sender_blocked: false,
        },
      }),
      {
        forwardOf: () => ({
          hidden: null,
          author: "Maya Kim",
          channel: "social",
        }),
      },
    );
    const [card] = byTestId("forwarded-card.frame");
    const words = drawnText(card!);
    expect(words).toContain("Forwarded");
    expect(words).toContain("Maya Kim");
    expect(words).toContain("in #social");
    expect(words).toContain("Formal tickets are live");
    expect(words).toContain("1 attachment");
  });

  it("draws a link's card under the words, and Pinned after them", () => {
    draw(
      message("https://example.com/rush", {
        is_pinned: true,
        link_preview: {
          url: "https://example.com/rush",
          site_name: "Example",
          title: "Rush week schedule",
          description: null,
          has_image: false,
          embed: null,
        },
      }),
    );
    const [card] = byTestId("link-card.frame");
    expect(card!.props.accessibilityLabel).toBe("Rush week schedule, Example");
    expect(screenText(tree!)).toContain(MESSAGE_WORDS.pinned);
  });

  it("opens the sender's page from the name, the face and a chip", () => {
    const openProfile = vi.fn();
    draw(
      message("@Treasurer can you pay the venue?", {
        mentions: ["role:Treasurer"],
      }),
      {
        authorOf: () => ({
          name: "Jordan Ellis",
          src: null,
          tint: null,
          roleColor: null,
          flair: false,
          profileId: "u1",
        }),
        openProfile,
        mentionedIn: () => "u7",
      },
    );
    const name = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.children[0] === "Jordan Ellis",
    );
    act(() => name.props.onPress());
    expect(openProfile).toHaveBeenLastCalledWith("u1");
    const [face] = byTestId("sender-face");
    const { top, bottom, left, right } = face!.props.hitSlop;
    expect(size.face + top + bottom).toBeGreaterThanOrEqual(size.touch);
    expect(size.face + left + right).toBeGreaterThanOrEqual(size.touch);
    act(() => face!.props.onPress());
    expect(openProfile).toHaveBeenCalledTimes(2);
    const chip = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.accessibilityRole === "link",
    );
    expect(drawnText(chip)).toContain("Treasurer");
    act(() => chip.props.onPress());
    expect(openProfile).toHaveBeenLastCalledWith("u7");
  });

  it("says a forwarded copy's original was deleted, and nothing of it", () => {
    draw(
      message("", {
        forwarded_from: {
          message_id: "orig",
          channel_id: null,
          sender_id: null,
          author_name: null,
          content: "",
          gif: null,
          attachment_count: 0,
          created_at: "2026-12-02T18:00:00Z",
          deleted: true,
          sender_blocked: false,
        },
      }),
      { forwardOf: () => ({ hidden: null, author: "Maya Kim", channel: "x" }) },
    );
    const [card] = byTestId("forwarded-card.frame");
    expect(drawnText(card!)).toContain("Original message was deleted");
    expect(drawnText(card!)).not.toContain("Maya Kim");
  });

  it("says only that a hidden copy is hidden", () => {
    draw(
      message("", {
        forwarded_from: {
          message_id: "orig",
          channel_id: null,
          sender_id: "u9",
          author_name: null,
          content: "secret",
          gif: null,
          attachment_count: 0,
          created_at: "2026-12-02T18:00:00Z",
          deleted: false,
          sender_blocked: true,
        },
      }),
      {
        forwardOf: () => ({
          hidden: "Message from a member you blocked",
          author: "Someone",
          channel: null,
        }),
      },
    );
    const words = drawnText(byTestId("forwarded-card.frame")[0]!);
    expect(words).toContain("Message from a member you blocked");
    expect(words).not.toContain("secret");
  });

  it("draws no link card on a deleted message", () => {
    draw(
      message("https://example.com", {
        is_deleted: true,
        link_preview: {
          url: "https://example.com",
          site_name: "Example",
          title: "Example",
          description: null,
          has_image: false,
          embed: null,
        },
      }),
    );
    expect(byTestId("link-card.frame")).toHaveLength(0);
  });

  it("leaves a chip that names no one plain", () => {
    draw(message("@Treasurer dues", { mentions: ["role:Treasurer"] }), {
      openProfile: vi.fn(),
      mentionedIn: () => null,
    });
    expect(
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.props.accessibilityRole === "link",
      ),
    ).toHaveLength(0);
  });

  it("opens nothing from a post no member wrote", () => {
    draw(message("Welcome to the chapter"), {
      authorOf: () => ({
        name: "Frapp",
        src: 1,
        tint: null,
        roleColor: null,
        flair: false,
        profileId: null,
      }),
      openProfile: vi.fn(),
    });
    const [face] = byTestId("sender-face");
    expect(face!.props.onPress).toBeUndefined();
  });
});

/** A store that always hands back `quote`, as `useReplyQuotes` would. */
function quotesOf(
  quote: ReplyQuote<string | number>,
): ReplyQuotes<string | number> {
  return { get: () => quote, subscribe: () => () => undefined };
}

describe("a reply's quote, in every state both apps draw (#8205)", () => {
  let tree: ReactTestRenderer | undefined;
  const draw = (row: ChatMessage, over: Partial<RowKit> = {}) => {
    act(() => {
      tree = create(
        <MessageRow
          message={row}
          startsRun
          endsRun
          tombstone={false}
          kit={kit(over)}
        />,
      );
    });
    return tree!;
  };
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const byTestId = (id: string) =>
    tree!.root.findAll((node) => node.props.testID === id);
  const reply = message("see you there", { reply_to_id: "m0" });

  for (const density of ["cozy", "compact", "bubbles"] as const) {
    for (const state of REPLY_QUOTE_STATES) {
      it(`${density}: ${state.name}`, () => {
        const jumpTo = vi.fn();
        draw(reply, { density, quotes: quotesOf(state.quote), jumpTo });
        const [quote] = byTestId("reply-quote.frame");
        expect(quote).toBeDefined();
        // Cozy and Compact join the quote to the row with a line; Bubbles
        // draws it in a bubble of its own.
        expect(byTestId("reply-quote.elbow")).toHaveLength(
          density === "bubbles" ? 0 : 1,
        );
        const name = byTestId("reply-quote.name");
        if (state.shows.name) {
          expect(drawnText(name[0]!)).toBe(state.shows.name);
          // Their role's colour, and their small face beside it.
          const nameStyle = flatStyle(name[0]!.props.style) as Record<
            string,
            unknown
          >;
          expect(nameStyle.color).toBe(state.quote.author?.roleColor);
        } else {
          expect(name).toHaveLength(0);
        }
        const [quoteNode] = byTestId("reply-quote.frame");
        expect(
          quoteNode!.findAll(
            (node) => node.type === Face && node.props.size === "tiny",
          ),
        ).toHaveLength(state.shows.name ? 1 : 0);
        const [words] = byTestId("reply-quote.line");
        expect(drawnText(words!)).toBe(state.shows.text);
        const style = flatStyle(words!.props.style) as Record<string, unknown>;
        expect(style.fontFamily === italicFont.regular).toBe(state.quiet);
        const [press] = byTestId("reply-quote.quote");
        expect(press!.props.disabled).toBe(!state.opens);
        if (state.opens) {
          act(() => press!.props.onPress());
          expect(jumpTo).toHaveBeenCalledWith("m0");
        }
        // A screen reader hears the quote with the row, and gets the jump
        // as a named action where the quote goes somewhere.
        const said = MESSAGE_WORDS.replyingTo(
          state.shows.name,
          state.shows.text,
        );
        const [row] = tree!.root.findAll(
          (node) =>
            typeof node.props.accessibilityLabel === "string" &&
            node.props.accessibilityLabel.includes(said),
        );
        expect(row).toBeDefined();
        const names = (
          (row!.props.accessibilityActions ?? []) as { name: string }[]
        ).map((action) => action.name);
        expect(names.includes("go-to-original")).toBe(state.opens);
      });
    }
  }

  it("draws no quote on a deleted reply", () => {
    draw(message("", { reply_to_id: "m0", is_deleted: true }), {
      quotes: quotesOf(REPLY_QUOTE_STATES[0]!.quote),
    });
    expect(byTestId("reply-quote.frame")).toHaveLength(0);
  });
});
