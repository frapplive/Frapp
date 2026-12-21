import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";

/**
 * The cards #7590 brought over from today's phone chat into the new look:
 * a sign-up, a Find a time, a form, a posted Frapp answer, a points change,
 * logged hours, a role picker, a rush candidate and an announcement, drawn
 * by the message row in place of the card's one line; and the audit log's
 * one quiet line. The words are read from the shared constants the cards
 * draw them from.
 */
const data = vi.hoisted(() => ({
  now: 0,
  permissions: [] as string[] | undefined,
  chapter: undefined as unknown,
  chapterPending: false,
  offline: false,
  toast: vi.fn(),
  opened: [] as string[],
  ownForm: undefined as unknown,
  serviceEntry: undefined as unknown,
  rush: undefined as unknown,
  vote: vi.fn(),
  bid: vi.fn(),
  pickable: {
    roles: [] as {
      id: string;
      name: string;
      held: boolean;
      joinable: boolean;
    }[],
    heldKnown: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  },
  roles: [] as unknown[],
  setPicked: vi.fn(),
  shareCsv: vi.fn(async () => true),
  openSource: vi.fn(async () => undefined),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
// The source chip names points in the chapter's word (#7551).
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
  pointWordsOf: () => ({ point: "point", points: "points" }),
}));
vi.mock("./open-link", () => ({
  openBodyLink: (href: string) => data.opened.push(href),
}));
vi.mock("../ui/toast", () => ({ toast: data.toast }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: data.offline }),
}));
vi.mock("@repo/hooks/own-form-response", () => ({
  useOwnFormResponse: () => ({ data: data.ownForm }),
}));
vi.mock("@/lib/chat/share-csv", () => ({ shareCsv: data.shareCsv }));
vi.mock("@/lib/ask/use-ask-source-opener", () => ({
  useAskSourceOpener: () => ({
    open: data.openSource,
    openingKey: null,
    failedOwner: null,
    clearNotice: vi.fn(),
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useNow: () => data.now,
  useMyPermissions: () => ({
    data: data.permissions ? { permissions: data.permissions } : undefined,
  }),
  useCurrentChapter: () => ({
    data: data.chapter,
    isError: false,
    isPending: data.chapterPending,
    fetchStatus: data.chapterPending ? "fetching" : "idle",
    refetch: vi.fn(),
  }),
  useServiceEntry: (id: string) => ({
    data: id ? data.serviceEntry : undefined,
  }),
  useRushCandidate: (id: string | undefined) => ({
    data: id ? data.rush : undefined,
    isError: false,
  }),
  useVoteRushCandidate: () => ({ mutate: data.vote, isPending: false }),
  useBidRushCandidate: () => ({ mutate: data.bid, isPending: false }),
  usePickableRoles: () => data.pickable,
  useRoles: () => ({ data: data.roles }),
  useSetPickedRole: () => ({ mutate: data.setPicked, isPending: false }),
}));

// The hours card reads its entry through `@repo/hooks/card-service-entry`,
// which takes these two from their own modules.
vi.mock("@repo/hooks/use-service-entries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-service-entries")>()),
  useServiceEntry: (id: string) => {
    return { data: id ? data.serviceEntry : undefined };
  },
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({
    data: data.permissions ? { permissions: data.permissions } : undefined,
  }),
}));

import type { BlockState } from "@repo/chat-core/blocks";
import { handedFindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import {
  FIND_TIME_ANSWER_LABELS,
  SCHEDULE_FIND_TIME_LABEL,
} from "@repo/chat-core/find-times";
import { FORM_PAGE_WORDS } from "@repo/chat-core/forms";
import { useRouter } from "expo-router";
import { ROLE_PICKER_CLOSED_CAPTION } from "@repo/chat-core/role-pickers";
import { RUSH_BID_WORDS, SERVICE_ENTRY_CARD_LABELS } from "@repo/hooks";
import {
  ASK_POST_COPY,
  CHAT_CARD_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  recordMentionToken,
  MORE_CARD_WORDS,
} from "@repo/validation";
import { color } from "@/frapp/theme";
import { drawnText, screenText } from "@/test/screen-text";
import { MessageRow, type RowKit } from "./message-row";

const VIEWER = "viewer-1";
const NOW = new Date(2026, 11, 1, 12, 0);
const READY_NO_BLOCKS: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};

let tree: ReactTestRenderer | null = null;

beforeEach(() => {
  data.now = NOW.getTime();
  data.permissions = [];
  data.chapter = {
    enabled_modules: {},
    subscription_status: "active",
    past_due_since: null,
  };
  data.chapterPending = false;
  data.offline = false;
  data.toast.mockReset();
  data.opened = [];
  data.ownForm = undefined;
  data.serviceEntry = undefined;
  data.rush = undefined;
  data.vote.mockReset();
  data.bid.mockReset();
  data.pickable = {
    roles: [],
    heldKnown: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  };
  data.roles = [];
  data.setPicked.mockReset();
  data.shareCsv.mockClear();
  data.openSource.mockClear();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
});

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "brothers",
    sender_id: "member-2",
    content: "the card's line",
    kind: "text",
    payload: null,
    reply_to_id: null,
    edited_at: null,
    is_deleted: false,
    created_at: "2026-11-29T16:02:00Z",
    client_message_id: "client-m1",
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...overrides,
  } as unknown as ChatMessage;
}

function draw(entry: ChatMessage, over: Partial<RowKit> = {}) {
  const answer = vi.fn();
  const kit: RowKit = {
    viewerId: VIEWER,
    density: "cozy",
    authorOf: () => ({
      name: "Elias Brandt",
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
    act: answer,
    memberCount: 47,
    ...over,
  };
  act(() => {
    tree?.unmount();
    tree = create(
      <MessageRow
        message={entry}
        startsRun
        endsRun
        tombstone={false}
        kit={kit}
      />,
    );
  });
  return { act: answer, kit };
}

const text = () => screenText(tree!);

/** Every `Text` as drawn whole, nested ones inside it included. */
const sentences = () =>
  tree!.root.findAllByType("Text" as never).map((node) => drawnText(node));

/** The host controls with this role whose label is `label`, or matches it. */
function controls(role: string, label: string | RegExp) {
  return tree!.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      node.props.accessibilityRole === role &&
      typeof node.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? node.props.accessibilityLabel === label
        : label.test(node.props.accessibilityLabel)),
  );
}

function only(role: string, label: string | RegExp) {
  const [node] = controls(role, label);
  if (!node) throw new Error(`no ${role} ${String(label)}`);
  return node;
}

const press = (node: { props: { onPress?: () => void } }) =>
  act(() => node.props.onPress?.());

describe("the sign-up card", () => {
  const SIGNUP = {
    title: "Philanthropy shifts",
    slots: [
      { id: "fri", label: "Friday", capacity: 2 },
      { id: "sat", label: "Saturday", capacity: 1 },
    ],
  };
  const claim = (userId: string, slots: string[]) => ({
    id: `claim-${userId}`,
    message_id: "m1",
    user_id: userId,
    action_type: "signup",
    payload: { slot_ids: slots },
    created_at: "2026-11-29T17:00:00Z",
  });

  it("draws each slot with its count and who holds it", () => {
    draw(
      message({
        kind: "signup",
        payload: SIGNUP,
        actions: [claim("u2", ["fri"]), claim("u3", ["sat"])],
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain("Sign-up · 2 of 3 spots taken");
    expect(text()).toContain("Philanthropy shifts");
    expect(text()).toContain("1/2");
    expect(text()).toContain("Person u2");
    expect(text()).toContain("2 people signed up");
    // Saturday is full and the viewer doesn't hold it: no tap.
    expect(only("button", "Full: Saturday").props.disabled).toBe(true);
  });

  it("claims a slot through the card's answer", () => {
    const { act: answer } = draw(
      message({ kind: "signup", payload: SIGNUP } as Partial<ChatMessage>),
    );
    press(only("button", "Sign up: Friday"));
    expect(answer).toHaveBeenCalledWith(expect.anything(), "signup", {
      slot_ids: ["fri"],
    });
  });

  it("takes no claim on a closed card", () => {
    draw(
      message({
        kind: "signup",
        payload: { ...SIGNUP, closed_at: "2026-11-30T00:00:00Z" },
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain("Sign-up · Closed");
    expect(only("button", "Sign up: Friday").props.disabled).toBe(true);
  });

  it("lets its organizer export the list", async () => {
    draw(
      message({
        kind: "signup",
        sender_id: VIEWER,
        payload: SIGNUP,
        actions: [claim("u2", ["fri"])],
      } as Partial<ChatMessage>),
    );
    await act(async () => {
      only("link", MORE_CARD_WORDS.exportList).props.onPress();
    });
    expect(data.shareCsv).toHaveBeenCalledTimes(1);
    expect(data.toast).not.toHaveBeenCalled();
  });

  it("says what Export does to a screen reader", () => {
    draw(
      message({
        kind: "signup",
        sender_id: VIEWER,
        payload: SIGNUP,
        actions: [claim("u2", ["fri"])],
      } as Partial<ChatMessage>),
    );
    expect(
      only("link", MORE_CARD_WORDS.exportList).props.accessibilityHint,
    ).toBe(MORE_CARD_WORDS.exportHint);
  });

  describe("a headcount", () => {
    const HEADCOUNT = {
      title: "Formal",
      format: "headcount",
      slots: [
        { id: "going", label: "Going", capacity: null },
        { id: "not_going", label: "Can't make it", capacity: null },
      ],
    };
    const answer = (slot: string, note?: string) => ({
      ...claim(VIEWER, [slot]),
      payload: { slot_ids: [slot], ...(note ? { note } : {}) },
    });
    const noteField = () => {
      const [field] = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === MORE_CARD_WORDS.noteLabel &&
          typeof node.props.onChangeText === "function",
      );
      if (!field) throw new Error("no note field");
      return field;
    };

    it("answers Going, and Can't make it in its place, keeping the note", () => {
      const { act: answerCard } = draw(
        message({
          kind: "signup",
          payload: HEADCOUNT,
        } as Partial<ChatMessage>),
      );
      press(only("button", /: Going$/));
      expect(answerCard).toHaveBeenLastCalledWith(expect.anything(), "signup", {
        slot_ids: ["going"],
      });
      const { act: again } = draw(
        message({
          kind: "signup",
          payload: HEADCOUNT,
          actions: [answer("going", "bringing a date")],
        } as Partial<ChatMessage>),
      );
      press(only("button", /: Can't make it$/));
      expect(again).toHaveBeenLastCalledWith(expect.anything(), "signup", {
        slot_ids: ["not_going"],
        note: "bringing a date",
      });
    });

    it("takes back the answer the viewer holds with a second tap", () => {
      const { act: answerCard } = draw(
        message({
          kind: "signup",
          payload: HEADCOUNT,
          actions: [answer("going")],
        } as Partial<ChatMessage>),
      );
      press(only("button", /: Going$/));
      expect(answerCard).toHaveBeenLastCalledWith(expect.anything(), "signup", {
        slot_ids: [],
      });
    });

    it("saves a note on the viewer's answer, and sends nothing for the same note", () => {
      const { act: answerCard } = draw(
        message({
          kind: "signup",
          payload: HEADCOUNT,
          actions: [answer("going", "late")],
        } as Partial<ChatMessage>),
      );
      press(only("link", MORE_CARD_WORDS.editNote));
      // The same note again: nothing to send.
      act(() => noteField().props.onSubmitEditing());
      expect(answerCard).not.toHaveBeenCalled();
      press(only("link", MORE_CARD_WORDS.editNote));
      act(() => noteField().props.onChangeText("  bringing a date  "));
      press(only("link", MORE_CARD_WORDS.saveNote));
      expect(answerCard).toHaveBeenCalledWith(expect.anything(), "signup", {
        slot_ids: ["going"],
        note: "bringing a date",
      });
    });

    it("offers no note, and takes no answer, where the viewer can't answer", () => {
      const { act: answerCard } = draw(
        message({
          kind: "signup",
          payload: { ...HEADCOUNT, closed_at: "2026-11-30T00:00:00Z" },
          actions: [answer("going")],
        } as Partial<ChatMessage>),
      );
      expect(controls("link", MORE_CARD_WORDS.addNote)).toEqual([]);
      press(only("button", /: Can't make it$/));
      expect(answerCard).not.toHaveBeenCalled();
      // Nothing to attach a note to: no answer held.
      draw(
        message({ kind: "signup", payload: HEADCOUNT } as Partial<ChatMessage>),
      );
      expect(controls("link", MORE_CARD_WORDS.addNote)).toEqual([]);
    });
  });
});

describe("the Find a time card", () => {
  const FIND = {
    title: "Exec retreat",
    duration_minutes: 60,
    closes_at: new Date(2026, 11, 5, 18, 0).toISOString(),
    options: [
      { id: "o1", starts_at: new Date(2026, 11, 4, 19, 0).toISOString() },
      { id: "o2", starts_at: new Date(2026, 11, 6, 19, 0).toISOString() },
    ],
  };

  it("draws each time, its counts and who said yes", () => {
    draw(
      message({
        kind: "find_time",
        payload: FIND,
        actions: [
          {
            id: "a1",
            message_id: "m1",
            user_id: "u2",
            action_type: "availability",
            payload: { answers: { o1: "yes" } },
            created_at: "2026-11-29T17:00:00Z",
          },
        ],
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain("Find a time");
    expect(text()).toContain("Exec retreat");
    expect(text()).toContain("1 yes");
    expect(text()).toContain("Person u2");
    expect(text()).toContain("1 person answered");
  });

  it("answers a time through the card's answer", () => {
    const { act: answer } = draw(
      message({ kind: "find_time", payload: FIND } as Partial<ChatMessage>),
    );
    const [yes] = controls("radio", FIND_TIME_ANSWER_LABELS.yes);
    press(yes!);
    expect(answer).toHaveBeenCalledWith(expect.anything(), "availability", {
      answers: { o1: "yes" },
    });
  });

  it("opens the event a scheduled card made", () => {
    draw(
      message({
        kind: "find_time",
        payload: { ...FIND, scheduled_option_id: "o1", event_id: "e9" },
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain("Find a time · Scheduled");
    press(only("link", "View event"));
    expect(data.opened).toEqual([recordMentionToken("event", "e9")]);
  });
});

describe("the Find a time card's Schedule (#7590)", () => {
  const FIND = {
    title: "Exec retreat",
    duration_minutes: 60,
    options: [
      { id: "o1", starts_at: new Date(2026, 11, 4, 19, 0).toISOString() },
      { id: "o2", starts_at: new Date(2026, 11, 6, 19, 0).toISOString() },
    ],
  };
  const MAKES_EVENTS = ["events:create", "members:view"];
  const card = (overrides: Partial<ChatMessage> = {}) =>
    message({ kind: "find_time", payload: FIND, ...overrides });
  const schedules = () => controls("link", SCHEDULE_FIND_TIME_LABEL);

  it("offers its poster Schedule on each time, which pushes New event filled in from it", () => {
    const push = useRouter().push as unknown as ReturnType<typeof vi.fn>;
    push.mockClear();
    data.permissions = MAKES_EVENTS;
    draw(card({ sender_id: VIEWER }));
    expect(schedules()).toHaveLength(2);
    expect(schedules()[1]!.props.accessibilityHint).toMatch(/^Schedule /);
    press(schedules()[1]!);
    expect(push.mock.calls).toEqual([
      ["/event-new?schedule=find-time%3Am1%3Ao2"],
    ]);
    // The template and the link ride beside the address.
    const handed = handedFindTimeSchedule("find-time:m1:o2");
    expect(handed?.template.draft.name).toBe("Exec retreat");
    expect(handed?.link).toEqual({
      channelId: "brothers",
      messageId: "m1",
      optionId: "o2",
      threadRootId: null,
    });
  });

  it("is a manager's who can make events, never a member's or someone who can't", () => {
    data.permissions = MAKES_EVENTS;
    draw(card());
    expect(schedules()).toEqual([]);

    data.permissions = ["channels:manage", ...MAKES_EVENTS];
    draw(card());
    expect(schedules()).toHaveLength(2);

    data.permissions = ["events:create"];
    draw(card({ sender_id: VIEWER }));
    expect(schedules()).toEqual([]);
  });

  it("is gone once a time is scheduled, and where nothing may be answered", () => {
    data.permissions = MAKES_EVENTS;
    draw(
      card({
        sender_id: VIEWER,
        payload: { ...FIND, scheduled_option_id: "o2", event_id: "e9" },
      } as Partial<ChatMessage>),
    );
    expect(schedules()).toEqual([]);
    draw(card({ sender_id: VIEWER }), { act: null });
    expect(schedules()).toEqual([]);
  });
});

describe("the form card", () => {
  const FORM = {
    title: "Formal RSVP",
    description: "Tell us about your date",
    questions: [
      { id: "q1", type: "short_answer", title: "Name" },
      { id: "q2", type: "yes_no", title: "Vegetarian?" },
    ],
    closes_at: new Date(2026, 11, 3, 21, 0).toISOString(),
  };

  it("draws its title, details, question count and when it closes", () => {
    data.ownForm = null;
    draw(message({ kind: "form", payload: FORM } as Partial<ChatMessage>));
    expect(text().split("\n")).toContain(MORE_CARD_WORDS.form);
    expect(text()).toContain("Formal RSVP");
    expect(text()).toContain("Tell us about your date");
    expect(text()).toMatch(/2 questions · Closes /);
    expect(tree!.root.findAllByProps({ testID: "form-answered" })).toEqual([]);
    // A member who didn't post it has the one button, and no Responses.
    expect(
      controls("button", /./).map((b) => b.props.accessibilityLabel),
    ).toEqual(["Fill out"]);
  });

  it("pushes the form's screen, and Responses for the member who posted it", () => {
    vi.mocked(useRouter().push).mockClear();
    data.ownForm = null;
    draw(
      message({
        kind: "form",
        payload: FORM,
        sender_id: VIEWER,
      } as Partial<ChatMessage>),
    );
    press(only("button", "Fill out"));
    press(only("button", FORM_PAGE_WORDS.responses));
    expect(vi.mocked(useRouter().push).mock.calls).toEqual([
      ["/form?channel=brothers&message=m1"],
      ["/form?channel=brothers&message=m1&view=responses"],
    ]);
  });

  it("waits while its answers load, and holds Fill out where nothing is answered", () => {
    data.ownForm = undefined;
    draw(message({ kind: "form", payload: FORM } as Partial<ChatMessage>));
    expect(controls("button", "Open")).toHaveLength(1);
    data.ownForm = null;
    draw(message({ kind: "form", payload: FORM } as Partial<ChatMessage>), {
      act: null,
    });
    expect(only("button", "Fill out").props.accessibilityHint).toBe(
      FORM_PAGE_WORDS.cantAnswerHere,
    );
  });

  it("says the viewer answered, and a closed form says Closed", () => {
    data.ownForm = { answers: {} };
    draw(
      message({
        kind: "form",
        payload: { ...FORM, closed_at: "2026-11-30T00:00:00Z" },
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain("Form · Closed");
    expect(text()).toContain(MORE_CARD_WORDS.formAnswered);
    expect(controls("button", "View your answers")).toHaveLength(1);
  });
});

describe("a posted Frapp answer", () => {
  const POSTED = {
    v: 1,
    ask_id: "ask-1",
    asked_by: "u5",
    question: "When is chapter meeting?",
    citations: [{ source: 0, at: 41 }],
    sources: [
      {
        kind: "events",
        title: "Chapter meeting",
        detail: null,
        date: null,
        target: { type: "meeting", meeting_id: "mt1" },
      },
    ],
  };

  it("says who asked, quotes the question, and draws the answer and its source", () => {
    draw(
      message({
        kind: "ask_answer",
        content: "Chapter meeting is Sunday at 7:00 PM.",
        payload: POSTED,
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain(ASK_POST_COPY.asked("Person u5"));
    expect(text()).toContain("When is chapter meeting?");
    expect(text()).toContain("Chapter meeting is Sunday at 7:00 PM.");
    // The marker; the chips fold into a count (Paul, 2026-12-15) that opens
    // the Ask page's chips, named "Source 1: …" as they are there.
    expect(controls("link", /^Source 1: Chapter meeting/)).toHaveLength(1);
    press(only("button", "1 source"));
    expect(controls("link", /^Source 1: Chapter meeting/)).toHaveLength(2);
  });

  it("opens a source from its chip and from its marker, as the Ask page does", () => {
    draw(
      message({
        kind: "ask_answer",
        content: "Chapter meeting is Sunday at 7:00 PM.",
        payload: POSTED,
      } as Partial<ChatMessage>),
    );
    press(only("button", "1 source"));
    const [marker, chip] = controls("link", /^Source 1: Chapter meeting/);
    expect(marker!.type).toBe("Text");
    press(chip!);
    press(marker!);
    expect(data.openSource).toHaveBeenCalledTimes(2);
    expect(data.openSource).toHaveBeenLastCalledWith(
      "m1",
      expect.objectContaining({ id: "0", title: "Chapter meeting" }),
    );
  });

  it("offers a file as a Download, and opens nothing for the asker's own records", () => {
    draw(
      message({
        kind: "ask_answer",
        content: "See the study guide.",
        payload: {
          ...POSTED,
          citations: [],
          sources: [
            {
              kind: "backwork",
              title: "Study guide",
              detail: null,
              date: null,
              target: { type: "backwork", backwork_id: "b1" },
            },
            {
              kind: "tasks",
              title: "Clean the kitchen",
              detail: null,
              date: null,
              target: null,
            },
          ],
        },
      } as Partial<ChatMessage>),
    );
    press(only("button", "2 sources"));
    expect(
      only("button", /^Source 1: Study guide.*\. Download$/),
    ).toBeDefined();
    expect(controls("link", /^Source 2:/)).toEqual([]);
  });

  it("says when the answer was cut short and some sources only partly shown", () => {
    draw(
      message({
        kind: "ask_answer",
        content: "Chapter meeting is Sunday at 7:00 PM.",
        payload: {
          ...POSTED,
          truncated: true,
          sources: [{ ...POSTED.sources[0], limited: true }],
        },
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain(ASK_POST_COPY.limited);
  });
});

describe("the points card", () => {
  it("says who granted how many to whom, and why", () => {
    draw(
      message({
        kind: "points",
        payload: {
          actor_user_id: "u1",
          actor_name: "Maya Kim",
          recipient_user_id: "u2",
          recipient_name: "Devin Okafor",
          amount: 5,
          category: "MANUAL",
          reason: "Ran the car wash",
        },
      } as Partial<ChatMessage>),
    );
    expect(text().split("\n")).toContain(MORE_CARD_WORDS.points);
    expect(sentences()).toContain("Maya Kim granted +5 points to Devin Okafor");
    expect(text()).toContain("Ran the car wash");
  });

  it("says a deduction with the typographic minus", () => {
    draw(
      message({
        kind: "points",
        payload: {
          actor_name: "Maya Kim",
          recipient_name: "Devin Okafor",
          amount: -1,
          category: "FINE",
          reason: "",
        },
      } as Partial<ChatMessage>),
    );
    expect(sentences()).toContain(
      "Maya Kim deducted −1 point from Devin Okafor",
    );
  });
});

describe("the service hours card", () => {
  const HOURS = {
    entry_id: "s1",
    user_id: VIEWER,
    user_name: "Sam Rivera",
    duration_minutes: 90,
    description: "Food bank",
    date: "2026-11-28",
  };

  it("says who logged how long on which day, and its live review", () => {
    data.permissions = ["members:view"];
    data.serviceEntry = { id: "s1", status: "APPROVED" };
    draw(message({ kind: "hours", payload: HOURS } as Partial<ChatMessage>));
    expect(
      sentences().some((line) => /^Sam Rivera logged .+ on .+2026$/.test(line)),
    ).toBe(true);
    expect(text()).toContain("Food bank");
    expect(sentences()).toContain(
      `${MORE_CARD_WORDS.hours} · ${SERVICE_ENTRY_CARD_LABELS.APPROVED}`,
    );
  });

  it("draws no status for a viewer who can't read the entry", () => {
    data.permissions = ["members:view"];
    data.serviceEntry = { id: "s1", status: "APPROVED" };
    draw(
      message({
        kind: "hours",
        payload: { ...HOURS, user_id: "someone-else" },
      } as Partial<ChatMessage>),
    );
    expect(tree!.root.findAllByProps({ testID: "hours-status" })).toEqual([]);
  });
});

describe("the role picker card", () => {
  const PICKER = { title: "Pick your teams", role_ids: ["r1", "r2", "r3"] };

  beforeEach(() => {
    data.pickable.roles = [
      { id: "r1", name: "Intramurals", held: false, joinable: true },
      { id: "r2", name: "Choir", held: true, joinable: true },
    ];
    data.roles = [
      { id: "r1", name: "Intramurals" },
      { id: "r2", name: "Choir" },
      { id: "r3", name: "Recruitment team" },
    ];
  });

  it("draws Join, Leave and a closed role for this viewer", () => {
    draw(
      message({ kind: "role_picker", payload: PICKER } as Partial<ChatMessage>),
    );
    expect(text()).toContain("Pick your teams");
    expect(
      controls("button", MORE_CARD_WORDS.joinRole("Intramurals")),
    ).toHaveLength(1);
    expect(controls("button", MORE_CARD_WORDS.leaveRole("Choir"))).toHaveLength(
      1,
    );
    expect(text()).toContain(ROLE_PICKER_CLOSED_CAPTION);
  });

  it("joins a role with the Add roles sheet's own write", () => {
    draw(
      message({ kind: "role_picker", payload: PICKER } as Partial<ChatMessage>),
    );
    press(only("button", MORE_CARD_WORDS.joinRole("Intramurals")));
    expect(data.setPicked).toHaveBeenCalledWith(
      { id: "r1", join: true },
      expect.anything(),
    );
  });

  it("waits for the viewer's own roles before offering a button", () => {
    data.pickable.heldKnown = false;
    draw(
      message({ kind: "role_picker", payload: PICKER } as Partial<ChatMessage>),
    );
    expect(text()).toContain(MORE_CARD_WORDS.rolesLoading);
    expect(controls("button", /^Join /)).toEqual([]);
  });
});

describe("the rush card", () => {
  const RUSH = {
    candidate_id: "c1",
    display_name: "Jamie Park",
    added_by_user_id: "u1",
    added_by_name: "Maya Kim",
  };

  it("draws who was added, by whom, and the live tally", () => {
    data.permissions = ["members:view", "rush:view", "rush:view_results"];
    data.rush = {
      id: "c1",
      display_name: "Jamie Park",
      vote_count: 3,
      viewer_has_voted: true,
      bid_state: "none",
    };
    draw(message({ kind: "rush", payload: RUSH } as Partial<ChatMessage>));
    expect(text()).toContain("Jamie Park");
    expect(text()).toContain(
      `${MORE_CARD_WORDS.addedBy("Maya Kim")} · 3 votes · you voted`,
    );
    expect(text()).toContain(MORE_CARD_WORDS.voted);
  });

  it("says an interest-form card came from the form, not a member (#5985)", () => {
    data.permissions = ["members:view", "rush:view", "rush:view_results"];
    data.rush = {
      id: "c1",
      display_name: "Jamie Park",
      vote_count: 3,
      viewer_has_voted: false,
      bid_state: "none",
    };
    draw(
      message({
        kind: "rush",
        payload: {
          candidate_id: "c1",
          display_name: "Jamie Park",
          stage: "new",
          from_interest_form: true,
        },
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain(`${MORE_CARD_WORDS.fromInterestForm} · 3 votes`);
    expect(text()).not.toContain("Added by");
  });

  it("keeps a deleted PNM's card as Withdrawn prospect, Closed, with no Vote or Extend bid (#5985)", () => {
    data.permissions = ["members:view", "rush:view", "rush:vote", "rush:bid"];
    data.rush = {
      id: "c1",
      display_name: "Jamie Park",
      vote_count: null,
      viewer_has_voted: false,
      bid_state: "none",
      closed_reason: "deleted_info",
    };
    draw(
      message({
        kind: "rush",
        payload: {
          candidate_id: "c1",
          display_name: "Withdrawn prospect",
          stage: "new",
          from_interest_form: true,
        },
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain("Withdrawn prospect");
    expect(text()).not.toContain("Jamie Park");
    expect(text()).toContain("Closed");
    expect(controls("button", MORE_CARD_WORDS.vote)).toEqual([]);
    expect(controls("button", RUSH_BID_WORDS.extend)).toEqual([]);
  });

  it("votes and extends a bid for a role that may", () => {
    data.permissions = ["members:view", "rush:view", "rush:vote", "rush:bid"];
    data.rush = {
      id: "c1",
      display_name: "Jamie Park",
      vote_count: null,
      viewer_has_voted: false,
      bid_state: "none",
    };
    draw(message({ kind: "rush", payload: RUSH } as Partial<ChatMessage>));
    press(only("button", MORE_CARD_WORDS.vote));
    expect(data.vote).toHaveBeenCalledWith("c1", expect.anything());
    press(only("button", RUSH_BID_WORDS.extend));
    expect(data.bid).toHaveBeenCalledWith("c1", expect.anything());
  });

  it("holds Vote and Extend bid while offline, says why, and sends nothing", () => {
    data.permissions = ["members:view", "rush:view", "rush:vote", "rush:bid"];
    data.offline = true;
    data.rush = {
      id: "c1",
      display_name: "Jamie Park",
      vote_count: null,
      viewer_has_voted: false,
      bid_state: "none",
    };
    draw(message({ kind: "rush", payload: RUSH } as Partial<ChatMessage>));
    const vote = only("button", MORE_CARD_WORDS.vote);
    const bid = only("button", RUSH_BID_WORDS.extend);
    expect(vote.props.accessibilityHint).toBe(CHAT_CARD_WORDS.offline);
    expect(bid.props.accessibilityHint).toBe(CHAT_CARD_WORDS.offline);
    press(vote);
    press(bid);
    expect(data.vote).not.toHaveBeenCalled();
    expect(data.bid).not.toHaveBeenCalled();
  });

  it("takes no tap on a card still sending, or while the chapter loads", () => {
    data.permissions = ["members:view", "rush:view", "rush:vote", "rush:bid"];
    data.rush = {
      id: "c1",
      display_name: "Jamie Park",
      vote_count: null,
      viewer_has_voted: false,
      bid_state: "none",
    };
    draw(
      message({
        kind: "rush",
        payload: RUSH,
        _status: "pending",
      } as Partial<ChatMessage>),
    );
    expect(
      only("button", MORE_CARD_WORDS.vote).props.accessibilityState.busy,
    ).toBe(true);
    press(only("button", MORE_CARD_WORDS.vote));
    press(only("button", RUSH_BID_WORDS.extend));
    data.chapterPending = true;
    draw(message({ kind: "rush", payload: RUSH } as Partial<ChatMessage>));
    expect(
      only("button", MORE_CARD_WORDS.vote).props.accessibilityState.busy,
    ).toBe(true);
    press(only("button", MORE_CARD_WORDS.vote));
    press(only("button", RUSH_BID_WORDS.extend));
    expect(data.vote).not.toHaveBeenCalled();
    expect(data.bid).not.toHaveBeenCalled();
  });

  it("offers nothing while Recruitment is off", () => {
    data.permissions = ["members:view", "rush:view", "rush:vote"];
    data.chapter = { enabled_modules: { rush: false } };
    data.rush = {
      id: "c1",
      display_name: "Jamie Park",
      vote_count: null,
      viewer_has_voted: false,
      bid_state: "none",
    };
    draw(message({ kind: "rush", payload: RUSH } as Partial<ChatMessage>));
    expect(controls("button", MORE_CARD_WORDS.vote)).toEqual([]);
  });
});

describe("the announcement card", () => {
  it("draws its words under its type line, once", () => {
    draw(
      message({
        kind: "announcement",
        content: "Chapter meeting moved to **Thursday**",
        payload: { body: "Chapter meeting moved to **Thursday**" },
      } as Partial<ChatMessage>),
    );
    const lines = text().split("\n");
    expect(lines).toContain(MORE_CARD_WORDS.announcement);
    expect(text().match(/Chapter meeting moved to/g)).toHaveLength(1);
    expect(text()).toContain("Thursday");
  });

  it("opens the profile of an @ it names, and holding it opens the row's sheet", () => {
    const openProfile = vi.fn();
    const openActions = vi.fn();
    const entry = message({
      kind: "announcement",
      content: "@Treasurer can you pay the venue?",
      payload: { body: "@Treasurer can you pay the venue?" },
      mentions: ["role:Treasurer"],
    } as Partial<ChatMessage>);
    draw(entry, { openProfile, openActions, mentionedIn: () => "u7" });
    const chip = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.accessibilityRole === "link",
    );
    expect(drawnText(chip)).toContain("Treasurer");
    act(() => chip.props.onPress());
    expect(openProfile).toHaveBeenCalledWith("u7");
    act(() => chip.props.onLongPress());
    expect(openActions).toHaveBeenCalledWith(entry);
  });
});

describe("the audit log's line", () => {
  it("draws a chapter change as one quiet line: who, what and when", () => {
    draw(
      message({
        kind: "system_audit",
        sender_id: null,
        content: "",
        payload: {
          action: "chapter_profile_updated",
          actor_user_id: "u1",
          diff: { accent_color: { from: "a", to: "b" } },
        },
      } as unknown as Partial<ChatMessage>),
    );
    const [line] = tree!.root.findAllByProps({ testID: "audit-line" });
    expect(line).toBeDefined();
    expect(text()).toContain("Person u1 updated the chapter profile");
    expect(text()).toContain("accent color");
    expect(tree!.root.findAllByProps({ testID: "message-card" })).toEqual([]);
  });

  const AUDIT = {
    kind: "system_audit",
    sender_id: null,
    content: "",
    payload: {
      action: "chapter_profile_updated",
      actor_user_id: "u1",
      diff: { accent_color: { from: "a", to: "b" } },
    },
  } as unknown as Partial<ChatMessage>;
  const auditLine = () => {
    const [line] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" && node.props.testID === "audit-line",
    );
    if (!line) throw new Error("no audit line");
    return line;
  };

  it("opens the row's sheet on a hold and from a screen reader, so a pinned entry can be unpinned", () => {
    const openActions = vi.fn();
    const entry = message({
      ...AUDIT,
      is_pinned: true,
    } as Partial<ChatMessage>);
    draw(entry, { openActions });
    expect(text()).toContain(MESSAGE_WORDS.pinned);
    expect(auditLine().props.accessibilityLabel).toMatch(
      new RegExp(`, ${MESSAGE_WORDS.pinned}$`),
    );
    act(() => auditLine().props.onLongPress());
    expect(openActions).toHaveBeenCalledWith(entry);
    const actions = auditLine().props.accessibilityActions as {
      name: string;
      label: string;
    }[];
    expect(actions.map((action) => action.label)).toEqual([
      MESSAGE_MENU_WORDS.menuLabel,
    ]);
    act(() =>
      auditLine().props.onAccessibilityAction({
        nativeEvent: { actionName: actions[0]!.name },
      }),
    );
    expect(openActions).toHaveBeenCalledTimes(2);
  });

  it("offers no sheet where the screen hosts none", () => {
    draw(message(AUDIT));
    expect(auditLine().props.onLongPress).toBeUndefined();
    expect(auditLine().props.accessibilityActions).toBeUndefined();
  });

  it("lights up where a jump lands, and while its sheet is up", () => {
    const flat = () =>
      JSON.stringify(auditLine().props.style ?? null).includes(
        `"backgroundColor":"${color.fillActive}"`,
      );
    draw(message(AUDIT));
    expect(flat()).toBe(false);
    const entry = message(AUDIT);
    act(() => {
      tree!.update(
        <MessageRow
          message={entry}
          startsRun
          endsRun
          tombstone={false}
          lit
          kit={{
            viewerId: VIEWER,
            density: "cozy",
            authorOf: () => ({
              name: "Frapp",
              src: null,
              tint: null,
              roleColor: null,
              flair: false,
            }),
            flair: { on: false, candles: null },
            canReact: false,
            blockState: READY_NO_BLOCKS,
            toggleReaction: vi.fn(),
            retry: vi.fn(),
            discard: vi.fn(),
            nameOf: (id) => `Person ${id}`,
            act: null,
            memberCount: null,
          }}
        />,
      );
    });
    expect(flat()).toBe(true);
    draw(entry, { openActions: vi.fn(), heldId: "m1" });
    expect(
      JSON.stringify(auditLine().props.style ?? null).includes(
        `"backgroundColor":"${color.held}"`,
      ),
    ).toBe(true);
  });

  it("reads only a system_audit row as an audit line", () => {
    draw(
      message({
        kind: "text",
        content: "a chapter change, typed",
        payload: AUDIT.payload,
      } as Partial<ChatMessage>),
    );
    expect(tree!.root.findAllByProps({ testID: "audit-line" })).toEqual([]);
    expect(text()).toContain("a chapter change, typed");
  });

  it("keeps a notice with no payload as a message", () => {
    draw(
      message({
        kind: "system_audit",
        content: "This poll has closed.",
      } as Partial<ChatMessage>),
    );
    expect(tree!.root.findAllByProps({ testID: "audit-line" })).toEqual([]);
    expect(text()).toContain("This poll has closed.");
  });
});
