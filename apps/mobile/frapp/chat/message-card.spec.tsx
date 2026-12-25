import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";

/**
 * The event, poll, task and minutes cards in a conversation on the phone (R6Cards,
 * step 4f of #6851), drawn by the message row in place of the card's one
 * line. Case for case web's `apps/web/frapp/chat/message-card.spec.tsx`,
 * with the words read from the same shared constants.
 */
const data = vi.hoisted(() => ({
  now: 0,
  required: false,
  permissions: [] as string[],
  event: { data: undefined as unknown, error: null as unknown },
  eventTypes: [] as unknown[],
  roster: undefined as unknown,
  chapter: undefined as unknown,
  chapterFetch: "idle" as "idle" | "fetching",
  chapterPending: false,
  chapterError: false,
  refetchChapter: vi.fn(),
  task: undefined as unknown,
  offline: false,
  attendanceIds: [] as string[],
  taskIds: [] as string[],
  updateStatus: vi.fn(),
  confirmTask: vi.fn(),
  toast: vi.fn(),
  opened: [] as string[],
  /** What the resolve says about a sent document, for this reader. */
  documentRead: undefined as unknown,
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("./open-link", () => ({
  openBodyLink: (href: string) => data.opened.push(href),
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(data.toast),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: data.offline }),
}));
// A shared event's card reads through `useSharedEvent`, which reads these
// two by their own paths, not through the barrel mocked below.
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useEvent: () => data.event,
}));
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/record-mentions")>()),
  useRecordMention: () => ({ data: data.documentRead }),
}));
vi.mock("@repo/hooks/use-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-now")>()),
  useNow: () => data.now,
}));
vi.mock("@repo/hooks/use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-types")>()),
  useEventTypes: () => ({ data: data.eventTypes }),
}));
vi.mock("@repo/hooks/use-event-excuses", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-excuses")>()),
  useRequiredOfViewer: () => () => data.required,
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    avatarFor: (id: string) => (id === "a" ? "https://x.test/a.png" : null),
    avatarTintFor: () => ({ fill: "rgb(1, 2, 3)", text: "rgb(4, 5, 6)" }),
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: data.permissions } }),
}));
vi.mock("@repo/hooks/use-attendance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-attendance")>()),
  useAttendance: (id: string) => {
    data.attendanceIds.push(id);
    return { data: id ? data.roster : undefined };
  },
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({
    data: data.chapter,
    isError: data.chapterError,
    isPending: data.chapterPending,
    fetchStatus: data.chapterFetch,
    refetch: data.refetchChapter,
  }),
}));
vi.mock("@repo/hooks/use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-tasks")>()),
  useTask: (id: string) => {
    data.taskIds.push(id);
    return { data: id ? data.task : undefined };
  },
  useUpdateTaskStatus: () => ({ mutate: data.updateStatus, isPending: false }),
  useConfirmTask: () => ({ mutate: data.confirmTask, isPending: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  // The minutes card's stripe (#7285), read from the same event and types.
  useEventTypeColorKey: () => {
    const typeId = (
      data.event as { data?: { event_type_id?: string | null } } | undefined
    )?.data?.event_type_id;
    const type = typeId
      ? (data.eventTypes as { id: string; color_key?: string | null }[]).find(
          (entry) => entry.id === typeId,
        )
      : undefined;
    return type?.color_key ?? null;
  },
}));

import type { BlockState } from "@repo/chat-core/blocks";
import { TASK_ACTION_LABELS } from "@repo/hooks";
import {
  CHAT_CARD_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  MINUTES_CARD_WORDS,
  minutesCardLine,
  recordMentionToken,
} from "@repo/validation";
import { color, eventTypeColor, opacity } from "@repo/theme/phone";
import { Face } from "@/frapp/ui/face";
import { emojiImageUrl } from "@/frapp/ui/emoji";
import { screenText } from "@/test/screen-text";
import { MessageRow, type RowKit } from "./message-row";
import { flatStyle } from "@/test/flat-style";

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
  data.event = { data: undefined, error: null };
  data.eventTypes = [];
  data.roster = undefined;
  data.chapter = {
    enabled_modules: {},
    subscription_status: "active",
    past_due_since: null,
  };
  data.chapterFetch = "idle";
  data.chapterPending = false;
  data.chapterError = false;
  data.required = false;
  data.refetchChapter.mockReset();
  data.toast.mockReset();
  data.task = undefined;
  data.offline = false;
  data.attendanceIds = [];
  data.taskIds = [];
  data.opened = [];
  data.updateStatus.mockReset();
  data.confirmTask.mockReset();
  data.documentRead = undefined;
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
    readerIds: Array.from({ length: 47 }, (_, index) => `r${index}`),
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
  return { act: answer, tree: tree!, kit };
}

const text = () => screenText(tree!);

/** The one drawn image of each emoji, by its Noto address. */
const emojiSources = () =>
  tree!.root
    .findAllByType("ExpoImage" as never)
    .map((image) => image.props.source);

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

const press = (node: { props: { onPress?: () => void } }) =>
  act(() => node.props.onPress?.());

const EVENT_PAYLOAD = {
  event_id: "e1",
  name: "Power Point Night",
  start_time: new Date(2026, 11, 4, 20, 0).toISOString(),
  end_time: new Date(2026, 11, 4, 22, 0).toISOString(),
  location: "Chapter house",
  point_value: 5,
  is_mandatory: false,
  created_at: "2026-11-29T16:02:00Z",
};

describe("the event card", () => {
  it("says an event is tentative, and that it requires you", () => {
    data.event = {
      data: { ...EVENT_PAYLOAD, id: "e1", is_tentative: true },
      error: null,
    };
    data.required = true;
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(text()).toContain("Event · Tentative · Required");
  });

  it("draws its type, name, when, where and points, and opens the event", () => {
    data.event = {
      data: { ...EVENT_PAYLOAD, id: "e1", event_type_id: "type-1" },
      error: null,
    };
    data.eventTypes = [
      { id: "type-1", name: "Brotherhood", color_key: "coral" },
    ];
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(text()).toContain("Event · Brotherhood");
    expect(text()).toContain("Power Point Night");
    expect(text()).toMatch(/· Chapter house · 5 points\n/);
    expect(text()).not.toContain("the card's line");
    const [open] = controls("link", CHAT_CARD_WORDS.openEvent);
    press(open!);
    expect(data.opened).toEqual([recordMentionToken("event", "e1")]);
  });

  it("draws from its snapshot until the event is read", () => {
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(text().split("\n")).toContain("Event");
    expect(text()).toContain("Power Point Night");
  });

  it("counts who checked in for an officer, and reads no roster for a member", () => {
    data.roster = [
      { user_id: "a", status: "PRESENT" },
      { user_id: "b", status: "LATE" },
      { user_id: "c", status: "ABSENT" },
    ];
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(text()).not.toMatch(/checked in/);
    expect(data.attendanceIds.every((id) => id === "")).toBe(true);

    data.permissions = ["events:view_attendance"];
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(text()).toContain(CHAT_CARD_WORDS.checkedIn(2));
    // The sender's face, then one for each of the two who checked in.
    expect(tree!.root.findAllByType(Face)).toHaveLength(3);
  });

  it("says an event it can't read isn't available, with nothing to open", () => {
    data.event = { data: undefined, error: { status: 404 } };
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(text()).toContain(CHAT_CARD_WORDS.eventUnavailable);
    expect(controls("link", CHAT_CARD_WORDS.openEvent)).toHaveLength(0);
  });

  it("never calls a role-hidden event deleted", () => {
    data.event = { data: undefined, error: { status: 404 } };
    draw(
      message({
        kind: "event",
        payload: { ...EVENT_PAYLOAD, required_role_ids: ["officers"] },
      }),
    );
    expect(text()).not.toMatch(/deleted/i);
    expect(text()).toContain(CHAT_CARD_WORDS.eventUnavailable);
    expect(text()).toContain("Power Point Night");
  });

  it("draws its stripe in the type's colour, or plain without one", () => {
    data.event = {
      data: { ...EVENT_PAYLOAD, id: "e1", event_type_id: "type-1" },
      error: null,
    };
    data.eventTypes = [
      { id: "type-1", name: "Brotherhood", color_key: "coral" },
    ];
    const { tree: coral } = draw(
      message({ kind: "event", payload: EVENT_PAYLOAD }),
    );
    const stripe = coral.root.findByProps({ testID: "chat-card.stripe" });
    expect(JSON.stringify(stripe.props.style)).toContain(eventTypeColor.coral);

    data.event = { data: { ...EVENT_PAYLOAD, id: "e1" }, error: null };
    const { tree: plain } = draw(
      message({ kind: "event", payload: EVENT_PAYLOAD }),
    );
    const flat = plain.root.findByProps({ testID: "chat-card.stripe" });
    expect(JSON.stringify(flat.props.style)).toContain(color.lineStrong);
  });
});

const POLL_PAYLOAD = {
  question: "formal date",
  options: [
    { id: "a", label: "april 11" },
    { id: "b", label: "april 18" },
    { id: "c", label: "april 25" },
  ],
  closes_at: new Date(2026, 11, 7, 21, 0).toISOString(),
};

function vote(userId: string, optionId: string) {
  return {
    id: `vote-${userId}`,
    message_id: "m1",
    user_id: userId,
    action_type: "vote",
    payload: { option_id: optionId },
    created_at: "2026-11-29T17:00:00Z",
  };
}

/** A pick-one poll's option is a radio, a pick-any poll's a checkbox. */
function option(label: string, role: "radio" | "checkbox" = "radio") {
  const [node] = controls(role, new RegExp(`^${label}, `));
  if (!node) throw new Error(`no option ${label}`);
  return node;
}

describe("the poll card", () => {
  const POLL_VOTES = [vote(VIEWER, "a"), vote("u2", "a"), vote("u3", "b")];

  it("draws the question, each option's count, and who voted of the members", () => {
    draw(
      message({
        kind: "poll",
        payload: POLL_PAYLOAD,
        actions: POLL_VOTES,
      } as Partial<ChatMessage>),
    );
    expect(text().split("\n")).toContain("Poll");
    expect(text()).toContain("formal date");
    expect(option("april 11").props.accessibilityLabel).toBe(
      CHAT_CARD_WORDS.option("april 11", 2, 67),
    );
    expect(option("april 25").props.accessibilityLabel).toBe(
      CHAT_CARD_WORDS.option("april 25", 0, 0),
    );
    expect(text()).toMatch(/\n3 of 47 voted · Closes /);
    // Each option writes its share beside its count, as today's card (#8075).
    expect(text()).toContain(CHAT_CARD_WORDS.tally(2, 67));
    expect(text()).toContain(CHAT_CARD_WORDS.tally(0, 0));
  });

  it("marks a pick-one poll's options round, one ticked (#8070)", () => {
    draw(
      message({
        kind: "poll",
        payload: POLL_PAYLOAD,
        actions: POLL_VOTES,
      } as Partial<ChatMessage>),
    );
    expect(text().split("\n")).toContain("Poll");
    expect(text()).not.toMatch(/Pick any/);
    expect(
      tree!.root.findAllByProps({ testID: "choice-mark-round" }),
    ).toHaveLength(2);
    expect(
      tree!.root.findAllByProps({ testID: "choice-mark-round-checked" }),
    ).toHaveLength(1);
    expect(
      tree!.root.findAll((node) =>
        /^choice-mark-square/.test(String(node.props.testID)),
      ),
    ).toHaveLength(0);
  });

  it("marks a pick-any poll's options square, keeping every pick ticked (#8070)", () => {
    const { act: answer } = draw(
      message({
        kind: "poll",
        payload: { ...POLL_PAYLOAD, choice_mode: "multi" },
        actions: [
          { ...vote(VIEWER, "a"), payload: { option_id: ["a", "c"] } },
          { ...vote("u2", "b"), payload: { option_id: ["b"] } },
        ],
      } as Partial<ChatMessage>),
    );
    expect(text().split("\n")).toContain("Poll · Pick any");
    expect(text()).not.toMatch(/Select one or more/);
    expect(controls("checkbox", /, \d+ votes?, \d+%$/)).toHaveLength(3);
    expect(
      option("april 11", "checkbox").props.accessibilityState.checked,
    ).toBe(true);
    expect(
      option("april 18", "checkbox").props.accessibilityState.checked,
    ).toBe(false);
    expect(
      option("april 25", "checkbox").props.accessibilityState.checked,
    ).toBe(true);
    expect(
      tree!.root.findAllByProps({ testID: "choice-mark-square-checked" }),
    ).toHaveLength(2);
    expect(
      tree!.root.findAllByProps({ testID: "choice-mark-square" }),
    ).toHaveLength(1);
    // A tap takes one back through the same vote path, keeping the other.
    press(option("april 11", "checkbox"));
    expect(answer).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      "vote",
      { option_id: ["c"] },
    );
  });

  it("names each option's poll for a screen reader", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }));
    expect(controls("radio", /, \d+ votes?, \d+%$/)).toHaveLength(3);
    expect(option("april 11").props.accessibilityHint).toBe("formal date");
  });

  it("builds two quick taps on a multi-choice poll on each other", () => {
    const { act: answer } = draw(
      message({
        kind: "poll",
        payload: { ...POLL_PAYLOAD, choice_mode: "multi" },
      } as Partial<ChatMessage>),
    );
    press(option("april 11", "checkbox"));
    press(option("april 18", "checkbox"));
    expect(answer).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ id: "m1" }),
      "vote",
      { option_id: ["a"] },
    );
    expect(answer).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ id: "m1" }),
      "vote",
      { option_id: ["a", "b"] },
    );
  });

  it("says when the Polls check failed, and Try again reads it again", () => {
    data.chapter = undefined;
    data.chapterFetch = "idle";
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }));
    expect(text()).toMatch(/Couldn't check whether polls are on/);
    expect(option("april 11").props.disabled).toBe(true);
    const [retry] = controls("link", CHAT_CARD_WORDS.retry);
    press(retry!);
    expect(data.refetchChapter).toHaveBeenCalledTimes(1);
  });

  it("checks your vote, and a tap votes for an option", () => {
    const { act: answer } = draw(
      message({
        kind: "poll",
        payload: POLL_PAYLOAD,
        actions: POLL_VOTES,
      } as Partial<ChatMessage>),
    );
    expect(option("april 11").props.accessibilityState.checked).toBe(true);
    expect(option("april 18").props.accessibilityState.checked).toBe(false);
    press(option("april 18"));
    expect(answer).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      "vote",
      { option_id: "b" },
    );
  });

  it("keeps a closed pick-any poll's marks, dimmed, and stops asking to pick", () => {
    draw(
      message({
        kind: "poll",
        payload: {
          ...POLL_PAYLOAD,
          choice_mode: "multi",
          closed_at: "2026-11-30T10:00:00Z",
        },
        actions: [{ ...vote(VIEWER, "a"), payload: { option_id: ["a"] } }],
      } as Partial<ChatMessage>),
    );
    expect(text()).not.toMatch(/Pick any/);
    expect(text()).toMatch(/More than one choice was allowed · /);
    const marks = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        /^choice-mark-square/.test(String(node.props.testID)),
    );
    expect(marks).toHaveLength(3);
    for (const mark of marks) {
      expect(flatStyle(mark.props.style).opacity).toBe(opacity.disabled);
    }
  });

  it("takes no vote once closed", () => {
    draw(
      message({
        kind: "poll",
        payload: { ...POLL_PAYLOAD, closed_at: "2026-11-30T10:00:00Z" },
        actions: POLL_VOTES,
      } as Partial<ChatMessage>),
    );
    expect(text()).toMatch(/· Closed(\n|$)/);
    expect(option("april 18").props.disabled).toBe(true);
  });

  it("takes no vote while Polls is off, and says why", () => {
    data.chapter = { enabled_modules: { polls: false } };
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }));
    expect(text()).toMatch(/Polls are turned off/);
    expect(option("april 11").props.disabled).toBe(true);
  });

  it("takes no vote on a message still sending", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD, _status: "pending" }));
    expect(option("april 11").props.disabled).toBe(true);
  });

  it("reads the chapter again once the phone is back online, after a read that failed offline", () => {
    data.chapter = undefined;
    data.chapterError = true;
    data.offline = true;
    const entry = message({ kind: "poll", payload: POLL_PAYLOAD });
    const { tree: drawn, kit } = draw(entry);
    expect(data.refetchChapter).not.toHaveBeenCalled();
    data.offline = false;
    act(() =>
      drawn.update(
        <MessageRow
          message={entry}
          startsRun
          endsRun
          tombstone={false}
          // A new kit, so the memoised row draws again.
          kit={{ ...kit }}
        />,
      ),
    );
    expect(data.refetchChapter).toHaveBeenCalledTimes(1);
  });

  it("takes no vote where nothing may be answered", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }), { act: null });
    expect(option("april 11").props.disabled).toBe(true);
  });
});

const TASK_PAYLOAD = {
  task_id: "t1",
  title: "Wash the kitchen rags",
  assigner_user_id: "member-2",
  assigner_name: "Ben Castillo",
  assignee_user_id: VIEWER,
  assignee_name: "Devin Okafor",
  due_date: null,
  status: "TODO",
  point_reward: 5,
  created_at: "2026-11-29T16:02:00Z",
};

function liveTask(overrides: Record<string, unknown> = {}) {
  return {
    id: "t1",
    status: "TODO",
    stored_status: "TODO",
    points_awarded: false,
    assignee_id: VIEWER,
    due_date: null,
    point_reward: 5,
    proof_kind: "photo",
    ...overrides,
  };
}

const button = (label: string) => controls("button", label);

describe("the task card", () => {
  it("draws its title, whose it is, what done needs and its points", () => {
    data.task = liveTask();
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(text()).toContain("Task · To do");
    expect(text()).toContain("Wash the kitchen rags");
    expect(text()).toContain("For you · A photo when done · 5 points");
  });

  it("says how far through its subtasks, and drops what done needs once done", () => {
    data.task = liveTask({
      subtasks: [
        { id: "s1", title: "a", done_at: "2026-11-29T17:00:00Z" },
        { id: "s2", title: "b", done_at: null },
      ],
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(text()).toContain(
      "For you · 1 of 2 subtasks · A photo when done · 5 points",
    );

    data.task = liveTask({
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: "2026-11-29T18:00:00Z",
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(text()).toContain("For you · 5 points");
  });

  it("names whom it is for now, and its points now, after an officer's edit", () => {
    data.permissions = ["tasks:manage"];
    data.task = liveTask({ assignee_id: "b", point_reward: 10 });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(text()).toContain("For Person b · A photo when done · 10 points");
  });

  it("sends your task that needs a photo to its page to mark it done", () => {
    data.task = liveTask({
      status: "IN_PROGRESS",
      stored_status: "IN_PROGRESS",
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(button(TASK_ACTION_LABELS.complete)).toHaveLength(0);
    const [open] = controls("link", CHAT_CARD_WORDS.openTask);
    press(open!);
    expect(data.opened).toEqual([recordMentionToken("task", "t1")]);
    expect(data.opened[0]).toContain("task=t1");
  });

  it("sends a task that was sent back to its page, where the reason is", () => {
    data.task = liveTask({
      status: "IN_PROGRESS",
      stored_status: "IN_PROGRESS",
      proof_kind: "none",
      sent_back_at: "2026-11-30T12:00:00Z",
      sent_back_reason: "the rags are still dirty",
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(button(TASK_ACTION_LABELS.complete)).toHaveLength(0);
    expect(controls("link", CHAT_CARD_WORDS.openTask)).toHaveLength(1);
  });

  it("lets an officer reach someone else's task until its points are paid", () => {
    data.permissions = ["tasks:manage"];
    data.task = liveTask({ assignee_id: "someone" });
    const theirs = { ...TASK_PAYLOAD, assignee_user_id: "someone" };
    draw(message({ kind: "task", payload: theirs }));
    for (const label of Object.values(TASK_ACTION_LABELS)) {
      expect(button(label)).toHaveLength(0);
    }
    expect(controls("link", CHAT_CARD_WORDS.openTask)).toHaveLength(1);

    data.task = liveTask({ assignee_id: "someone", points_awarded: true });
    draw(message({ kind: "task", payload: theirs }));
    expect(controls("link", CHAT_CARD_WORDS.openTask)).toHaveLength(0);
  });

  it("starts your task with a tap", () => {
    data.task = liveTask();
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    press(button(TASK_ACTION_LABELS.start)[0]!);
    expect(data.updateStatus).toHaveBeenCalledWith(
      { id: "t1", body: { status: "IN_PROGRESS" } },
      expect.anything(),
    );
  });

  it("offers nothing on someone else's task, and doesn't read it", () => {
    data.task = liveTask({ assignee_id: "someone" });
    draw(
      message({
        kind: "task",
        payload: { ...TASK_PAYLOAD, assignee_user_id: "someone" },
      }),
    );
    expect(text().split("\n")).toContain("Task");
    expect(text()).toMatch(/\nFor Devin Okafor · 5 points(\n|$)/);
    expect(button(TASK_ACTION_LABELS.start)).toHaveLength(0);
    expect(data.taskIds.every((id) => id === "")).toBe(true);
  });

  it("offers nothing on a task already done", () => {
    data.task = liveTask({
      status: "COMPLETED",
      stored_status: "COMPLETED",
      points_awarded: true,
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(text()).toContain("Task · Confirmed");
    for (const label of Object.values(TASK_ACTION_LABELS)) {
      expect(button(label)).toHaveLength(0);
    }
  });

  it("offers nothing until the task is read, or while Tasks is off", () => {
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(button(TASK_ACTION_LABELS.start)).toHaveLength(0);

    data.task = liveTask();
    data.chapter = { enabled_modules: { tasks: false } };
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(button(TASK_ACTION_LABELS.start)).toHaveLength(0);
  });

  it("holds Start back while offline, and says why", () => {
    data.task = liveTask();
    data.offline = true;
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    const [start] = button(TASK_ACTION_LABELS.start);
    expect(start!.props.accessibilityState.disabled).toBe(true);
    expect(start!.props.accessibilityHint).toBe(CHAT_CARD_WORDS.offline);
    press(start!);
    expect(data.updateStatus).not.toHaveBeenCalled();
  });

  it("marks a task that needs no proof done with a tap", () => {
    data.task = liveTask({
      status: "IN_PROGRESS",
      stored_status: "IN_PROGRESS",
      proof_kind: "none",
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    press(button(TASK_ACTION_LABELS.complete)[0]!);
    expect(data.updateStatus).toHaveBeenCalledWith(
      { id: "t1", body: { status: "COMPLETED" } },
      expect.anything(),
    );
  });

  it("says why a refused tap failed, in the card's words when the server says nothing better", () => {
    data.task = liveTask();
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    press(button(TASK_ACTION_LABELS.start)[0]!);
    const [, options] = data.updateStatus.mock.calls[0] as [
      unknown,
      { onError: (error: unknown) => void },
    ];
    options.onError(new Error("boom"));
    expect(data.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: CHAT_CARD_WORDS.startFailed,
      }),
    );
  });

  it("holds the buttons on a message still sending", () => {
    data.task = liveTask();
    draw(message({ kind: "task", payload: TASK_PAYLOAD, _status: "pending" }));
    const [start] = button(TASK_ACTION_LABELS.start);
    expect(start!.props.accessibilityState.busy).toBe(true);
    press(start!);
    expect(data.updateStatus).not.toHaveBeenCalled();
  });

  it("holds the buttons while the chapter loads", () => {
    data.task = liveTask();
    data.chapter = undefined;
    data.chapterPending = true;
    data.chapterFetch = "fetching";
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    const [start] = button(TASK_ACTION_LABELS.start);
    expect(start!.props.accessibilityState.busy).toBe(true);
    press(start!);
    expect(data.updateStatus).not.toHaveBeenCalled();
  });

  it("holds Start back in a chat only chapter", () => {
    data.task = liveTask();
    data.chapter = { enabled_modules: {}, chat_only: true };
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    const [start] = button(TASK_ACTION_LABELS.start);
    expect(start!.props.accessibilityState.disabled).toBe(true);
    press(start!);
    expect(data.updateStatus).not.toHaveBeenCalled();
  });

  it("confirms someone else's task that needed no proof with a tap", () => {
    data.permissions = ["tasks:manage"];
    data.task = liveTask({
      assignee_id: "someone",
      status: "COMPLETED",
      stored_status: "COMPLETED",
      proof_kind: "none",
    });
    draw(
      message({
        kind: "task",
        payload: { ...TASK_PAYLOAD, assignee_user_id: "someone" },
      }),
    );
    press(button(TASK_ACTION_LABELS.confirm)[0]!);
    expect(data.confirmTask).toHaveBeenCalledWith("t1", expect.anything());
    const [, options] = data.confirmTask.mock.calls[0] as [
      unknown,
      { onError: (error: unknown) => void },
    ];
    options.onError(new Error("boom"));
    expect(data.toast).toHaveBeenCalledWith({
      line: CHAT_CARD_WORDS.confirmFailed,
      tone: "error",
    });
  });

  it("sends an officer to the task's page to look at a photo before confirming", () => {
    data.permissions = ["tasks:manage"];
    data.task = liveTask({
      assignee_id: "someone",
      status: "COMPLETED",
      stored_status: "COMPLETED",
    });
    draw(
      message({
        kind: "task",
        payload: { ...TASK_PAYLOAD, assignee_user_id: "someone" },
      }),
    );
    expect(button(TASK_ACTION_LABELS.confirm)).toHaveLength(0);
    expect(controls("link", CHAT_CARD_WORDS.openTask)).toHaveLength(1);
  });
});

describe("every other card", () => {
  it("keeps its one line", () => {
    draw(
      message({
        kind: "signup",
        content: "Sign up for the car wash",
        payload: { slots: [] },
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain("Sign up for the car wash");
    expect(
      tree!.root.findAllByProps({ testID: "chat-card.frame" }),
    ).toHaveLength(0);
  });

  it("keeps its one line when its payload doesn't read", () => {
    draw(
      message({
        kind: "poll",
        content: "formal date",
        payload: { question: "formal date", options: [] },
      } as Partial<ChatMessage>),
    );
    expect(text()).toContain("formal date");
    expect(controls("radio", /, \d+ votes?, \d+%$/)).toHaveLength(0);
  });
});

describe("emoji in people's names (#6796)", () => {
  it("draws a task's assignee in Noto, keeping the characters", () => {
    data.task = liveTask({ assignee_id: "sam" });
    draw(
      message({
        kind: "task",
        payload: {
          ...TASK_PAYLOAD,
          assignee_user_id: "sam",
          assignee_name: "Sam 🏈",
        },
      }),
    );
    expect(text()).toContain("For Sam ");
    expect(emojiSources()).toEqual([emojiImageUrl("🏈")]);
  });
});

describe("a card in the row", () => {
  it("leads with the time and name in Compact, which has no name line", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }), {
      density: "compact",
    });
    const lines = text().split("\n");
    const name = lines.findIndex((line) => line.includes("Elias Brandt"));
    expect(name).toBeGreaterThan(-1);
    expect(name).toBeLessThan(lines.indexOf("Poll"));
  });

  it("dims a card still sending in Bubbles, and says it is sending", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD, _status: "pending" }), {
      density: "bubbles",
    });
    const dimmed = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "View" &&
        JSON.stringify(node.props.style ?? null).includes(
          `"opacity":${opacity.inFlight}`,
        ),
    );
    expect(dimmed).toHaveLength(1);
    expect(
      dimmed[0]!.findAllByProps({ testID: "chat-card.frame" }).length,
    ).toBeGreaterThan(0);
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessible === true &&
          node.props.accessibilityLabel === MESSAGE_WORDS.sending,
      ),
    ).toHaveLength(1);
  });

  it("leaves the row's controls each reachable, not one element", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }));
    // The row is the outermost Pressable: press and hold opens its sheet.
    const [row] = tree!.root.findAllByType("Pressable" as never);
    expect(row!.props.accessible).toBe(false);
    expect(row!.props.accessibilityLabel).toBeUndefined();
    expect(row!.props.accessibilityActions).toBeUndefined();
    expect(controls("radio", /, \d+ votes?, \d+%$/)).toHaveLength(3);
  });

  it("gives a screen reader the row's sheet on a card row, before the card (#7036)", () => {
    const openActions = vi.fn();
    const openProfile = vi.fn();
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }), {
      openActions,
      openProfile,
      authorOf: () => ({
        name: "Elias Brandt",
        src: null,
        tint: null,
        roleColor: null,
        flair: true,
        profileId: "member-2",
      }),
    });
    const [carrier] = tree!.root.findAllByProps({
      testID: "card-row-actions",
    });
    expect(carrier!.props.accessible).toBe(true);
    expect(carrier!.props.accessibilityLabel).toMatch(/^Elias Brandt, /);
    // Read before the card: it comes ahead of the card's own controls.
    const hosts = tree!.root.findAll((node) => typeof node.type === "string");
    const [firstOption] = controls("radio", /, \d+ votes?, \d+%$/);
    expect(hosts.indexOf(carrier!)).toBeGreaterThan(-1);
    expect(hosts.indexOf(carrier!)).toBeLessThan(hosts.indexOf(firstOption!));
    const names = (
      carrier!.props.accessibilityActions as { name: string; label: string }[]
    ).map((action) => action.label);
    expect(names).toContain(MESSAGE_MENU_WORDS.menuLabel);
    expect(names).toContain(MESSAGE_WORDS.openProfileAction);
    act(() =>
      carrier!.props.onAccessibilityAction({
        nativeEvent: { actionName: "message-actions" },
      }),
    );
    expect(openActions).toHaveBeenCalledTimes(1);
    act(() =>
      carrier!.props.onAccessibilityAction({
        nativeEvent: { actionName: "open-profile" },
      }),
    );
    expect(openProfile).toHaveBeenCalledWith("member-2");
    // Read once: the byline it stands for is hidden from a screen reader.
    const hidden = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.importantForAccessibility === "no-hide-descendants",
    );
    expect(hidden.length).toBeGreaterThan(0);
  });

  it("draws Edited and Pinned under a card, and says them with what the row would (#7590)", () => {
    draw(
      message({
        kind: "poll",
        payload: POLL_PAYLOAD,
        edited_at: "2026-11-29T16:05:00Z",
        is_pinned: true,
        mentions: [VIEWER],
        thread: {
          reply_count: 2,
          last_reply_at: null,
          recent_sender_ids: [],
        },
      } as Partial<ChatMessage>),
      { openThread: vi.fn() },
    );
    const [marks] = tree!.root.findAllByProps({ testID: "row-marks" });
    expect(marks).toBeDefined();
    expect(text()).toContain(`${MESSAGE_WORDS.edited} ${MESSAGE_WORDS.pinned}`);
    // Said once, by the carrier, not again from the line.
    expect(marks!.props.importantForAccessibility).toBe("no-hide-descendants");
    const [carrier] = tree!.root.findAllByProps({
      testID: "card-row-actions",
    });
    const label = carrier!.props.accessibilityLabel as string;
    expect(label).toContain(MESSAGE_WORDS.edited);
    expect(label).toContain(MESSAGE_WORDS.pinned);
    expect(label).toContain(MESSAGE_WORDS.mentionsYou);
    expect(label).toContain(MESSAGE_WORDS.replies(2));
  });

  it("draws Pinned under a card in Bubbles too, on the speaker's side", () => {
    draw(
      message({
        kind: "poll",
        payload: POLL_PAYLOAD,
        is_pinned: true,
      } as Partial<ChatMessage>),
      { density: "bubbles" },
    );
    expect(text().split("\n")).toContain(MESSAGE_WORDS.pinned);
    expect(text()).not.toContain(MESSAGE_WORDS.edited);
  });

  it("draws no carrier on a row that isn't a card", () => {
    draw(message({ content: "plain words" }));
    expect(tree!.root.findAllByProps({ testID: "card-row-actions" })).toEqual(
      [],
    );
  });

  it("sits on the speaker's side in Bubbles, not in a bubble", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }), {
      density: "bubbles",
    });
    expect(
      tree!.root.findAllByProps({ testID: "chat-card.frame" }),
    ).not.toEqual([]);
    expect(tree!.root.findAllByProps({ testID: "bubble-theirs" })).toEqual([]);
  });
});

const MINUTES_PAYLOAD = {
  meeting_id: "meeting-1",
  event_id: "e9",
  title: "Chapter",
  starts_at: new Date(2026, 10, 29, 19, 0).toISOString(),
  meeting_type: "chapter",
  other_label: null,
  content_is_label: false,
};
const MINUTES_LINE = minutesCardLine(
  MINUTES_PAYLOAD as Parameters<typeof minutesCardLine>[0],
);

describe("a document sent with Send in chat (#8187)", () => {
  const DOC = "5b1f4b7e-8d2a-4c3e-9f10-2a6b7c8d9e01";
  const sent = (note?: string) =>
    message({
      content: `${recordMentionToken("document", DOC)}${note ? `\n${note}` : ""}`,
    });
  const read = (extra: Record<string, unknown>) => ({
    key: `document:${DOC}`,
    state: "ok",
    title: null,
    date: null,
    author: null,
    ...extra,
  });

  it("names the document and its folder, and Open goes where its pill goes", () => {
    data.documentRead = read({
      title: "Risk management policy",
      folder: "Exec",
    });
    draw(sent("Read section 4 before Sunday"));
    const lines = text().split("\n");
    expect(lines).toContain("Document");
    expect(lines).toContain("Risk management policy");
    expect(lines).toContain("Exec");
    expect(text()).toContain("Read section 4 before Sunday");
    expect(text()).not.toContain("frapp.live");
    const [open] = controls("link", "Open");
    press(open!);
    expect(data.opened).toEqual([recordMentionToken("document", DOC)]);
  });

  it("names it once, on the card, in every density (#8971)", () => {
    data.documentRead = read({ title: "Risk management policy" });
    for (const density of ["cozy", "compact", "bubbles"] as const) {
      draw(sent("Read section 4"), { density });
      expect(text().split("Risk management policy")).toHaveLength(2);
      expect(text().split("Read section 4")).toHaveLength(2);
      expect(tree!.root.findAllByProps({ testID: "document-pill" })).toEqual(
        [],
      );
    }
  });

  it("says Private document with a lock, never the name, to a reader who can't open it", () => {
    data.documentRead = read({ state: "hidden" });
    draw(sent());
    expect(text()).toContain("Private document");
    expect(controls("link", "Open")).toHaveLength(0);
    expect(
      tree!.root.findAllByProps({ testID: "document-card-hidden" }).length,
    ).toBeGreaterThan(0);
  });

  it("says Removed document once it is gone", () => {
    data.documentRead = read({ state: "removed" });
    draw(sent());
    expect(text()).toContain("Removed document");
    expect(controls("link", "Open")).toHaveLength(0);
  });
});

describe("the minutes card (#7285)", () => {
  it("draws its type, the meeting's name and day, and opens the event", () => {
    data.event = {
      data: { ...EVENT_PAYLOAD, id: "e9", event_type_id: "type-chapter" },
      error: null,
    };
    data.eventTypes = [
      { id: "type-chapter", name: "Chapter meeting", color_key: "amber" },
    ];
    draw(
      message({
        kind: "minutes",
        content: "minutes are up",
        payload: MINUTES_PAYLOAD,
      }),
    );
    const lines = text().split("\n");
    expect(lines).toContain(MINUTES_CARD_WORDS.type);
    expect(lines).toContain("Chapter");
    expect(MINUTES_LINE).toBe("Sunday, November 29 · Chapter meeting");
    expect(text()).toContain(MINUTES_LINE);
    // In the event type's colour, as web's: the board's yellow is a
    // Chapter meeting's type.
    const stripe = tree!.root.findByProps({ testID: "chat-card.stripe" });
    expect(JSON.stringify(stripe.props.style)).toContain(eventTypeColor.amber);
    const [open] = controls("button", MINUTES_CARD_WORDS.open);
    press(open!);
    expect(data.opened).toEqual([recordMentionToken("event", "e9")]);
  });

  it("draws the sender's note above the card", () => {
    draw(
      message({
        kind: "minutes",
        content: "minutes are up",
        payload: MINUTES_PAYLOAD,
      }),
    );
    const all = text();
    expect(all).toContain("minutes are up");
    expect(all.indexOf("minutes are up")).toBeLessThan(
      all.indexOf(MINUTES_CARD_WORDS.type),
    );
  });

  it("draws no note when the words are the server's line for older builds", () => {
    const fallback = `Minutes · Chapter · ${MINUTES_LINE}`;
    draw(
      message({
        kind: "minutes",
        content: fallback,
        payload: { ...MINUTES_PAYLOAD, content_is_label: true },
      }),
    );
    expect(text()).not.toContain(fallback);
    expect(text()).toContain(MINUTES_LINE);
  });

  it("draws the note in a bubble above the card in Bubbles", () => {
    draw(
      message({
        kind: "minutes",
        content: "minutes are up",
        payload: MINUTES_PAYLOAD,
      }),
      { density: "bubbles" },
    );
    expect(
      tree!.root.findAllByProps({ testID: "bubble-theirs" }).length,
    ).toBeGreaterThan(0);
    expect(
      tree!.root.findAllByProps({ testID: "chat-card.frame" }),
    ).toHaveLength(1);
  });

  it("offers no Open once the event was deleted", () => {
    draw(
      message({
        kind: "minutes",
        content: "minutes are up",
        payload: { ...MINUTES_PAYLOAD, event_id: null },
      }),
    );
    expect(text()).toContain(MINUTES_LINE);
    expect(controls("button", MINUTES_CARD_WORDS.open)).toEqual([]);
  });
});

describe("an event that leaves people out, sent here (#8279)", () => {
  const EVENT = "7c2e4b7e-8d2a-4c3e-9f10-2a6b7c8d9e02";
  const sent = (note?: string) =>
    message({
      content: `${recordMentionToken("event", EVENT)}${note ? `\n${note}` : ""}`,
    });
  const read = (extra: Record<string, unknown>) => ({
    key: `event:${EVENT}`,
    state: "ok",
    title: null,
    date: null,
    author: null,
    ...extra,
  });

  it("says it is private once, on the card, over its note (#8971)", () => {
    data.documentRead = read({ state: "hidden" });
    for (const density of ["cozy", "compact", "bubbles"] as const) {
      draw(sent("Anything is useful"), { density });
      expect(text().split("Private event")).toHaveLength(2);
      // The pill joins its words with a no-break space.
      expect(text()).not.toMatch(/an\sevent/);
      expect(text().split("Anything is useful")).toHaveLength(2);
    }
  });

  it("draws the whole event card, from the reader's own read, for a reader it invites", () => {
    data.documentRead = read({ title: "Work Week Day 1", date: "2027-01-09" });
    data.event = {
      data: {
        id: EVENT,
        name: "Work Week Day 1",
        start_time: "2027-01-09T17:00:00.000Z",
        end_time: "2027-01-09T23:00:00.000Z",
        location: null,
        point_value: 200,
      },
      error: null,
    };
    draw(sent("Anything is useful"));
    expect(text()).toContain("Work Week Day 1");
    expect(text()).toContain("200 points");
    expect(text()).toContain("Anything is useful");
    expect(text()).not.toContain("frapp.live");
  });

  it("says Private event with a lock, and nothing of it, to a reader it doesn't invite", () => {
    data.documentRead = read({ state: "hidden" });
    data.event = { data: undefined, error: { status: 404 } };
    draw(sent("Anything is useful"));
    expect(text()).toContain("Private event");
    expect(text()).toContain("You aren't invited to this one");
    expect(text()).toContain("Anything is useful");
    expect(
      tree!.root.findAllByProps({ testID: "shared-event-card-hidden" }).length,
    ).toBeGreaterThan(0);
  });

  it("says Removed event once it is gone", () => {
    data.documentRead = read({ state: "removed" });
    draw(sent());
    expect(text()).toContain("Removed event");
  });
});
