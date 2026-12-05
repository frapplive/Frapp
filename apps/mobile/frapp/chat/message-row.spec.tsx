import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";

const state = vi.hoisted(() => ({
  opened: [] as string[],
  task: undefined as Record<string, unknown> | null | undefined,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("./open-link", () => ({
  openBodyLink: (href: string) => state.opened.push(href),
}));
vi.mock("@repo/hooks", async () => {
  const tasks = await vi.importActual<
    typeof import("@repo/hooks/task-mentions")
  >("@repo/hooks/task-mentions");
  return {
    taskMentionShown: tasks.taskMentionShown,
    useChapterAccent: () => null,
    useNowDate: () => new Date("2026-12-05T12:00:00Z"),
    useTaskMention: () => ({ data: state.task }),
  };
});

import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import {
  MESSAGE_WORDS,
  TASK_MENTION_HIDDEN_LABEL,
  taskMentionToken,
} from "@repo/validation";
import { accent, color, font, italicFont, monoFont } from "@/frapp/theme";
import { emojiImageUrl } from "@/frapp/ui/emoji";
import { screenText } from "@/test/screen-text";
import { MessageRow, type RowKit } from "./message-row";

const ROLE_COLOR = "role-colour";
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
    authorOf: () => ({
      name: "Jordan Ellis",
      src: null,
      tint: null,
      roleColor: null,
      flair: true,
    }),
    flair: { on: false, candles: null },
    retry: vi.fn(),
    discard: vi.fn(),
    ...over,
  };
}

/** The flattened style of the one `Text` that draws exactly these words. */
function styleOf(tree: ReactTestRenderer, words: string) {
  const [node] = tree.root.findAll(
    (candidate) =>
      (candidate.type as unknown) === "Text" &&
      candidate.children.length === 1 &&
      candidate.children[0] === words,
  );
  if (!node) throw new Error(`nothing draws "${words}"`);
  return Object.assign(
    {},
    ...[node.props.style].flat(Infinity).filter(Boolean),
  ) as Record<string, unknown>;
}

/**
 * One message's words and its name line on the phone (#6851, step 4a2):
 * web's formatting from the shared rules, chat links kept in the app, the
 * role mark and the Holiday season's flair.
 */
describe("a message on the phone, in the new look", () => {
  let tree: ReactTestRenderer | undefined;
  const draw = (
    row: ChatMessage,
    over: Partial<RowKit> = {},
    startsRun = true,
  ) => {
    act(() => {
      tree = create(
        <MentionChipTargetsContext.Provider
          value={{ members: [], roleNames: ["Treasurer"] }}
        >
          <MessageRow
            message={row}
            startsRun={startsRun}
            tombstone={false}
            kit={kit(over)}
          />
        </MentionChipTargetsContext.Provider>,
      );
    });
    return tree!;
  };
  beforeEach(() => {
    state.opened = [];
    state.task = undefined;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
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
        [node.props.style]
          .flat(Infinity)
          .some((style) => style?.fontFamily === font.semibold),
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
      (image) => Object.assign({}, ...[image.props.style].flat()).width,
    );
    expect(widths[0]).toBeGreaterThan(widths[1]);
    expect(styleOf(drawn, "🙂").fontFamily).toBe(monoFont);
    // The row is still named with the characters themselves.
    const label = drawn.root.findAllByProps({ accessible: true })[0]!.props
      .accessibilityLabel as string;
    expect(label).toContain("Win 🏆 nice 🎉 👍🏽 🙂");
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
    expect(shown.root.findAllByProps({ testID: "task-pill" })).not.toEqual([]);
    expect(screenText(shown)).toContain("Book the bus");
    expect(screenText(shown)).not.toContain("http");
    act(() => tree?.unmount());

    state.task = { id: TASK_ID, state: "hidden" };
    expect(screenText(draw(message(taskMentionToken(TASK_ID))))).toContain(
      TASK_MENTION_HIDDEN_LABEL.replace(/ /g, "\u00a0"),
    );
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
    const [mark] = drawn.root.findAll(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.children.length === 1 &&
        node.children[0] === ` ${MESSAGE_WORDS.edited}`,
    );
    const body = mark!.parent!;
    const at = body.children.indexOf(mark!);
    expect(body.children[at - 1]).toBe("\n");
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
    expect(off.root.findAllByProps({ testID: "flair-hat" })).toEqual([]);
    expect(off.root.findAllByProps({ testID: "flair-holly" })).toEqual([]);
    act(() => tree?.unmount());

    const on = draw(message("hi"), { flair: { on: true, candles: null } });
    expect(on.root.findAllByProps({ testID: "flair-hat" })).not.toEqual([]);
    expect(on.root.findAllByProps({ testID: "flair-holly" })).not.toEqual([]);
  });

  it("draws that night's menorah in the holly's place during Hanukkah", () => {
    const drawn = draw(message("hi"), { flair: { on: true, candles: 3 } });
    expect(
      drawn.root.findAllByProps({ testID: "flair-menorah-3" }),
    ).not.toEqual([]);
    expect(drawn.root.findAllByProps({ testID: "flair-holly" })).toEqual([]);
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
    expect(system.root.findAllByProps({ testID: "flair-hat" })).toEqual([]);
    expect(system.root.findAllByProps({ testID: "flair-holly" })).toEqual([]);
    act(() => tree?.unmount());

    const followOn = draw(
      message("and another"),
      { flair: { on: true, candles: null } },
      false,
    );
    expect(followOn.root.findAllByProps({ testID: "flair-hat" })).toEqual([]);
  });
});
