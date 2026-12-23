import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { VirtuosoMockContext } from "react-virtuoso";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { CHAT_CARD_WORDS, recordMentionToken } from "@repo/validation";
import { resetEmojiChoicesForTests } from "./emoji-choices";
import { MessageRow, type RowKit } from "./message-row";
import { emojiSources, notoPath } from "@/tests/emoji";

/**
 * The event, poll, task and minutes cards in a conversation (R6Cards,
 * R15Meetings), drawn by the message row in place of the card's one line.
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
  refetchChapter: vi.fn(),
  task: undefined as unknown,
  offline: false,
  attendanceIds: [] as string[],
  taskIds: [] as string[],
  updateStatus: vi.fn(),
  confirmTask: vi.fn(),
  toast: vi.fn(),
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
    avatarFor: (id: string) => (id === "a" ? "/a.png" : null),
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
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: data.offline }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("./message-files", () => ({ MessageFiles: () => null }));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(data.toast),
}));

const VIEWER = "viewer-1";
const NOW = new Date(2026, 11, 1, 12, 0);

beforeEach(() => {
  localStorage.clear();
  resetEmojiChoicesForTests();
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
  data.required = false;
  data.refetchChapter.mockReset();
  data.toast.mockReset();
  data.task = undefined;
  data.offline = false;
  data.attendanceIds = [];
  data.taskIds = [];
  data.updateStatus.mockReset();
  data.confirmTask.mockReset();
  data.documentRead = undefined;
});
afterEach(cleanup);

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "brothers",
    sender_id: "member-2",
    author_name: null,
    author_avatar_path: null,
    author_external_id: null,
    content: "the card's line",
    kind: "text",
    payload: null,
    reply_to_id: null,
    is_pinned: false,
    pinned_at: null,
    edited_at: null,
    is_deleted: false,
    created_at: "2026-11-29T16:02:00Z",
    client_message_id: "client-m1",
    attachment_count: 0,
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...overrides,
  } as ChatMessage;
}

function draw(entry: ChatMessage, kit: Partial<RowKit> = {}) {
  const act = vi.fn();
  const full: RowKit = {
    viewerId: VIEWER,
    authorOf: () => ({ name: "Elias Brandt", src: null, tint: null }),
    openProfile: null,
    mentionedIn: () => null,
    forwardOf: () => null,
    nameOf: (id) => `Person ${id}`,
    reactionsOf: (message) => message.reactions,
    menuOf: () => [],
    canReply: true,
    startReply: vi.fn(),
    toggleReaction: vi.fn(),
    canReact: true,
    openThread: null,
    retry: vi.fn(),
    discard: vi.fn(),
    jumpTo: vi.fn(),
    act,
    memberCount: 47,
    ...kit,
  };
  const view = render(
    <VirtuosoMockContext.Provider
      value={{ viewportHeight: 288, itemHeight: 32 }}
    >
      <div role="list">
        <MessageRow message={entry} startsRun tombstone={false} kit={full} />
      </div>
    </VirtuosoMockContext.Provider>,
  );
  return { act, container: view.container };
}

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
    expect(screen.getByText("Event · Tentative · Required")).toBeTruthy();
  });

  it("says the event's points in the chapter's word (#7551)", () => {
    pointWords.current = { point: "merit", points: "merits" };
    try {
      data.event = { data: { ...EVENT_PAYLOAD, id: "e1" }, error: null };
      draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
      expect(screen.getByText(/· Chapter house · 5 merits$/)).toBeTruthy();
    } finally {
      pointWords.current = { point: "point", points: "points" };
    }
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
    expect(screen.getByText("Event · Brotherhood")).toBeTruthy();
    expect(screen.getByText("Power Point Night")).toBeTruthy();
    expect(screen.getByText(/· Chapter house · 5 points$/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: CHAT_CARD_WORDS.openEvent })
        .getAttribute("href"),
    ).toBe("/events?event=e1");
    expect(screen.queryByText("the card's line")).toBeNull();
  });

  it("draws from its snapshot until the event is read", () => {
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(screen.getByText("Event")).toBeTruthy();
    expect(screen.getByText("Power Point Night")).toBeTruthy();
  });

  it("counts who checked in for an officer, and reads no roster for a member", () => {
    data.roster = [
      { user_id: "a", status: "PRESENT" },
      { user_id: "b", status: "LATE" },
      { user_id: "c", status: "ABSENT" },
    ];
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(screen.queryByText(/checked in/)).toBeNull();
    expect(data.attendanceIds.every((id) => id === "")).toBe(true);
    cleanup();

    data.permissions = ["events:view_attendance"];
    const { container } = draw(
      message({ kind: "event", payload: EVENT_PAYLOAD }),
    );
    expect(screen.getByText(CHAT_CARD_WORDS.checkedIn(2))).toBeTruthy();
    // Each face as the members pane draws it: initials on the person's own
    // tint (a photo replaces them once it loads, which jsdom never does).
    expect(container.innerHTML).toContain("rgb(1, 2, 3)");
  });

  it("says an event it can't read isn't available, with nothing to open", () => {
    data.event = { data: undefined, error: { status: 404 } };
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    expect(screen.getByText(CHAT_CARD_WORDS.eventUnavailable)).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: CHAT_CARD_WORDS.openEvent }),
    ).toBeNull();
  });

  it("never calls a role-hidden event deleted", () => {
    // `GET /v1/events/:id` 404s an event aimed at roles the viewer isn't in,
    // as it does a deleted one, so the card can't tell them apart.
    data.event = { data: undefined, error: { status: 404 } };
    draw(
      message({
        kind: "event",
        payload: { ...EVENT_PAYLOAD, required_role_ids: ["officers"] },
      }),
    );
    expect(screen.queryByText(/deleted/i)).toBeNull();
    expect(screen.getByText(CHAT_CARD_WORDS.eventUnavailable)).toBeTruthy();
    expect(screen.getByText("Power Point Night")).toBeTruthy();
  });

  it("draws its stripe in the type's colour, or plain without one", () => {
    data.event = {
      data: { ...EVENT_PAYLOAD, id: "e1", event_type_id: "type-1" },
      error: null,
    };
    data.eventTypes = [
      { id: "type-1", name: "Brotherhood", color_key: "coral" },
    ];
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    const row = screen.getByRole("listitem");
    expect(row.querySelector(".fr\\:bg-event-coral")).not.toBeNull();
    expect(row.querySelector(".fr\\:bg-line-strong")).toBeNull();
    cleanup();

    data.event = { data: { ...EVENT_PAYLOAD, id: "e1" }, error: null };
    draw(message({ kind: "event", payload: EVENT_PAYLOAD }));
    const plain = screen.getByRole("listitem");
    expect(plain.querySelector(".fr\\:bg-line-strong")).not.toBeNull();
    expect(plain.querySelector("[class*='fr:bg-event-']")).toBeNull();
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
  return screen.getByRole(role, { name: new RegExp(`^${label}, `) });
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
    expect(screen.getByText("Poll")).toBeTruthy();
    expect(screen.getByText("formal date")).toBeTruthy();
    expect(option("april 11").getAttribute("aria-label")).toBe(
      CHAT_CARD_WORDS.option("april 11", 2, 67),
    );
    expect(option("april 25").getAttribute("aria-label")).toBe(
      CHAT_CARD_WORDS.option("april 25", 0, 0),
    );
    expect(screen.getByText(/^3 of 47 voted · Closes /)).toBeTruthy();
    // Each option writes its share beside its count, as today's card (#8075).
    expect(screen.getByText(CHAT_CARD_WORDS.tally(2, 67))).toBeTruthy();
    expect(screen.getByText(CHAT_CARD_WORDS.tally(0, 0))).toBeTruthy();
  });

  it("groups the options under the question", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }));
    const group = screen.getByRole("radiogroup", { name: "formal date" });
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
  });

  it("marks a pick-one poll's options round, one ticked (#8070)", () => {
    const { container } = draw(
      message({
        kind: "poll",
        payload: POLL_PAYLOAD,
        actions: POLL_VOTES,
      } as Partial<ChatMessage>),
    );
    expect(screen.getByText("Poll")).toBeTruthy();
    expect(screen.queryByText(/Pick any/)).toBeNull();
    const marks = container.querySelectorAll("[data-shape]");
    expect(marks).toHaveLength(3);
    for (const mark of marks) {
      expect(mark.getAttribute("data-shape")).toBe("round");
    }
    expect(container.querySelectorAll("[data-checked]")).toHaveLength(1);
    expect(option("april 11").getAttribute("aria-checked")).toBe("true");
    expect(option("april 18").getAttribute("aria-checked")).toBe("false");
  });

  it("marks a pick-any poll's options square, keeping every pick ticked (#8070)", async () => {
    const { act, container } = draw(
      message({
        kind: "poll",
        payload: { ...POLL_PAYLOAD, choice_mode: "multi" },
        actions: [
          { ...vote(VIEWER, "a"), payload: { option_id: ["a", "c"] } },
          { ...vote("u2", "b"), payload: { option_id: ["b"] } },
        ],
      } as Partial<ChatMessage>),
    );
    expect(screen.getByText("Poll · Pick any")).toBeTruthy();
    expect(screen.queryByText(/Select one or more/)).toBeNull();
    const group = screen.getByRole("group", { name: "formal date" });
    expect(within(group).getAllByRole("checkbox")).toHaveLength(3);
    const marks = container.querySelectorAll("[data-shape]");
    expect(marks).toHaveLength(3);
    for (const mark of marks) {
      expect(mark.getAttribute("data-shape")).toBe("square");
    }
    expect(option("april 11", "checkbox").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(option("april 18", "checkbox").getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(option("april 25", "checkbox").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(container.querySelectorAll("[data-checked]")).toHaveLength(2);
    // A press takes one back through the same vote path, keeping the other.
    await userEvent.click(option("april 11", "checkbox"));
    expect(act).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      "vote",
      { option_id: ["c"] },
    );
  });

  it("builds two quick presses on a multi-choice poll on each other", async () => {
    const { act } = draw(
      message({
        kind: "poll",
        payload: { ...POLL_PAYLOAD, choice_mode: "multi" },
      } as Partial<ChatMessage>),
    );
    await userEvent.click(option("april 11", "checkbox"));
    await userEvent.click(option("april 18", "checkbox"));
    expect(act).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ id: "m1" }),
      "vote",
      { option_id: ["a"] },
    );
    expect(act).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ id: "m1" }),
      "vote",
      { option_id: ["a", "b"] },
    );
  });

  it("says when the Polls check failed, and Try again reads it again", async () => {
    data.chapter = undefined;
    data.chapterFetch = "idle";
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }));
    expect(
      screen.getByText(/Couldn't check whether polls are on/),
    ).toBeTruthy();
    expect((option("april 11") as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(
      screen.getByRole("button", { name: CHAT_CARD_WORDS.retry }),
    );
    expect(data.refetchChapter).toHaveBeenCalledTimes(1);
  });

  it("checks your vote, and a press votes for an option", async () => {
    const { act } = draw(
      message({
        kind: "poll",
        payload: POLL_PAYLOAD,
        actions: POLL_VOTES,
      } as Partial<ChatMessage>),
    );
    expect(option("april 11").getAttribute("aria-checked")).toBe("true");
    expect(option("april 18").getAttribute("aria-checked")).toBe("false");
    await userEvent.click(option("april 18"));
    expect(act).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      "vote",
      { option_id: "b" },
    );
  });

  it("keeps a closed pick-any poll's marks, dimmed, and stops asking to pick", () => {
    const { container } = draw(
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
    expect(screen.queryByText(/Pick any/)).toBeNull();
    expect(
      screen.getByText(/^More than one choice was allowed · /),
    ).toBeTruthy();
    const marks = container.querySelectorAll("[data-shape]");
    expect(marks).toHaveLength(3);
    for (const mark of marks) {
      expect(mark.className).toContain("fr:opacity-disabled");
    }
    expect(container.querySelectorAll("[data-checked]")).toHaveLength(1);
  });

  it("takes no vote once closed", async () => {
    const { act } = draw(
      message({
        kind: "poll",
        payload: { ...POLL_PAYLOAD, closed_at: "2026-11-30T10:00:00Z" },
        actions: POLL_VOTES,
      } as Partial<ChatMessage>),
    );
    expect(screen.getByText(/· Closed$/)).toBeTruthy();
    expect((option("april 18") as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(option("april 18"));
    expect(act).not.toHaveBeenCalled();
  });

  it("takes no vote while Polls is off, and says why", () => {
    data.chapter = { enabled_modules: { polls: false } };
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }));
    expect(screen.getByText(/Polls are turned off/)).toBeTruthy();
    expect((option("april 11") as HTMLButtonElement).disabled).toBe(true);
  });

  it("takes no vote on a message still sending", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD, _status: "pending" }));
    expect((option("april 11") as HTMLButtonElement).disabled).toBe(true);
  });

  it("takes no vote where nothing may be answered", () => {
    draw(message({ kind: "poll", payload: POLL_PAYLOAD }), { act: null });
    expect((option("april 11") as HTMLButtonElement).disabled).toBe(true);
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

describe("the task card", () => {
  it("draws its title, whose it is, what done needs and its points", () => {
    data.task = liveTask();
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(screen.getByText("Task · To do")).toBeTruthy();
    expect(screen.getByText("Wash the kitchen rags")).toBeTruthy();
    expect(
      screen.getByText("For you · A photo when done · 5 points"),
    ).toBeTruthy();
  });

  it("says how far through its subtasks, and drops what done needs once done", () => {
    data.task = liveTask({
      subtasks: [
        { id: "s1", title: "a", done_at: "2026-11-29T17:00:00Z" },
        { id: "s2", title: "b", done_at: null },
      ],
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(
      screen.getByText(
        "For you · 1 of 2 subtasks · A photo when done · 5 points",
      ),
    ).toBeTruthy();
    cleanup();

    data.task = liveTask({
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: "2026-11-29T18:00:00Z",
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(screen.getByText("For you · 5 points")).toBeTruthy();
  });

  it("says the task's points in the chapter's word (#7551)", () => {
    pointWords.current = { point: "merit", points: "merits" };
    try {
      data.task = liveTask({ assignee_id: "b", point_reward: 1 });
      data.permissions = ["tasks:manage"];
      draw(message({ kind: "task", payload: TASK_PAYLOAD }));
      expect(
        screen.getByText("For Person b · A photo when done · 1 merit"),
      ).toBeTruthy();
    } finally {
      pointWords.current = { point: "point", points: "points" };
    }
  });

  it("names whom it is for now, and its points now, after an officer's edit", () => {
    data.permissions = ["tasks:manage"];
    data.task = liveTask({ assignee_id: "b", point_reward: 10 });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(
      screen.getByText("For Person b · A photo when done · 10 points"),
    ).toBeTruthy();
  });

  it("sends your task that needs a photo to its page to mark it done", () => {
    data.task = liveTask({
      status: "IN_PROGRESS",
      stored_status: "IN_PROGRESS",
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    expect(
      screen.getByRole("link", { name: CHAT_CARD_WORDS.openTask }),
    ).toHaveProperty("href", expect.stringContaining("task=t1"));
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
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    expect(
      screen.getByRole("link", { name: CHAT_CARD_WORDS.openTask }),
    ).toBeTruthy();
  });

  it("lets an officer reach someone else's task until its points are paid", () => {
    data.permissions = ["tasks:manage"];
    data.task = liveTask({ assignee_id: "someone" });
    draw(
      message({
        kind: "task",
        payload: { ...TASK_PAYLOAD, assignee_user_id: "someone" },
      }),
    );
    for (const name of ["Start", "Mark done", "Confirm"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(
      screen.getByRole("link", { name: CHAT_CARD_WORDS.openTask }),
    ).toBeTruthy();
    cleanup();

    data.task = liveTask({ assignee_id: "someone", points_awarded: true });
    draw(
      message({
        kind: "task",
        payload: { ...TASK_PAYLOAD, assignee_user_id: "someone" },
      }),
    );
    expect(
      screen.queryByRole("link", { name: CHAT_CARD_WORDS.openTask }),
    ).toBeNull();
  });

  it("starts your task with a press", async () => {
    data.task = liveTask();
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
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
    expect(screen.getByText("Task")).toBeTruthy();
    expect(screen.getByText(/^For Devin Okafor · 5 points$/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(data.taskIds.every((id) => id === "")).toBe(true);
  });

  it("offers nothing on a task already done", () => {
    data.task = liveTask({
      status: "COMPLETED",
      stored_status: "COMPLETED",
      points_awarded: true,
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(screen.getByText("Task · Confirmed")).toBeTruthy();
    for (const name of ["Start", "Mark done", "Confirm"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("offers nothing until the task is read, or while Tasks is off", () => {
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    cleanup();

    data.task = liveTask();
    data.chapter = { enabled_modules: { tasks: false } };
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("holds Start back while offline", async () => {
    data.task = liveTask();
    data.offline = true;
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    const start = screen.getByRole("button", { name: "Start" });
    expect(start.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(start);
    expect(data.updateStatus).not.toHaveBeenCalled();
  });

  it("marks a task that needs no proof done with a press", async () => {
    data.task = liveTask({
      status: "IN_PROGRESS",
      stored_status: "IN_PROGRESS",
      proof_kind: "none",
    });
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    await userEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(data.updateStatus).toHaveBeenCalledWith(
      { id: "t1", body: { status: "COMPLETED" } },
      expect.anything(),
    );
  });

  it("says why a refused press failed, in the card's words when the server says nothing better", async () => {
    data.task = liveTask();
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    const [, options] = data.updateStatus.mock.calls[0] as [
      unknown,
      { onError: (error: unknown) => void },
    ];
    options.onError(new Error("boom"));
    expect(data.toast).toHaveBeenCalledWith({
      line: CHAT_CARD_WORDS.startFailed,
      tone: "error",
    });
  });

  it("holds the buttons while the chapter loads", async () => {
    data.task = liveTask();
    data.chapter = undefined;
    data.chapterPending = true;
    data.chapterFetch = "fetching";
    draw(message({ kind: "task", payload: TASK_PAYLOAD }));
    const start = screen.getByRole("button", { name: "Start" });
    expect(start.getAttribute("aria-busy")).toBe("true");
    await userEvent.click(start);
    expect(data.updateStatus).not.toHaveBeenCalled();
  });

  it("holds Start back on a chapter whose subscription lapsed", async () => {
    data.task = liveTask();
    for (const chapter of [
      {
        enabled_modules: {},
        subscription_status: "past_due",
        past_due_since: "2026-01-01T00:00:00Z",
      },
      { enabled_modules: {}, subscription_status: "canceled" },
    ]) {
      data.chapter = chapter;
      draw(message({ kind: "task", payload: TASK_PAYLOAD }));
      const start = screen.getByRole("button", { name: "Start" });
      expect(start.getAttribute("aria-disabled")).toBe("true");
      await userEvent.click(start);
      expect(data.updateStatus).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("confirms someone else's task that needed no proof with a press", async () => {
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
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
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
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
    expect(
      screen
        .getByRole("link", { name: CHAT_CARD_WORDS.openTask })
        .getAttribute("href"),
    ).toBe("/events?task=t1");
  });
});

const MINUTES_PAYLOAD = {
  meeting_id: "meeting-1",
  event_id: "e1",
  title: "Chapter",
  starts_at: new Date(2026, 10, 29, 18, 48).toISOString(),
  meeting_type: "chapter",
  other_label: null,
  content_is_label: false,
};

describe("the minutes card (#7285)", () => {
  it("draws Minutes, the meeting's name, its day and kind, and opens the event", () => {
    draw(
      message({
        kind: "minutes",
        content: "minutes are up",
        payload: MINUTES_PAYLOAD,
      }),
    );
    const row = screen.getByRole("listitem");
    expect(within(row).getByText("Minutes")).toBeTruthy();
    expect(within(row).getByText("Chapter")).toBeTruthy();
    expect(
      within(row).getByText("Sunday, November 29 · Chapter meeting"),
    ).toBeTruthy();
    expect(
      within(row).getByRole("link", { name: "Open" }).getAttribute("href"),
    ).toBe("/events?event=e1");
    // The note the sender typed, above the card.
    expect(within(row).getByText("minutes are up")).toBeTruthy();
  });

  it("has nothing to open once the event is gone", () => {
    draw(
      message({
        kind: "minutes",
        content: "minutes are up",
        payload: { ...MINUTES_PAYLOAD, event_id: null },
      }),
    );
    expect(screen.queryByRole("link", { name: "Open" })).toBeNull();
    expect(screen.getByText("Chapter")).toBeTruthy();
  });

  it("never draws the fallback line when the sender typed no note", () => {
    const fallback =
      "Minutes · Chapter · Sunday, November 29 · Chapter meeting";
    draw(
      message({
        kind: "minutes",
        content: fallback,
        payload: { ...MINUTES_PAYLOAD, content_is_label: true },
      }),
    );
    expect(screen.queryByText(fallback)).toBeNull();
    expect(screen.getByText("Minutes")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open" })).toBeTruthy();
  });

  it("draws its stripe in the event type's colour, or plain without one", () => {
    data.event = {
      data: { id: "e1", event_type_id: "type-1" },
      error: null,
    };
    data.eventTypes = [{ id: "type-1", name: "Chapter", color_key: "amber" }];
    draw(message({ kind: "minutes", payload: MINUTES_PAYLOAD }));
    const row = screen.getByRole("listitem");
    expect(row.querySelector(".fr\\:bg-event-amber")).not.toBeNull();
    cleanup();

    // A member the event doesn't invite can't read it: plain.
    data.event = { data: undefined, error: { status: 404 } };
    draw(message({ kind: "minutes", payload: MINUTES_PAYLOAD }));
    const plain = screen.getByRole("listitem");
    expect(plain.querySelector(".fr\\:bg-line-strong")).not.toBeNull();
    expect(plain.querySelector("[class*='fr:bg-event-']")).toBeNull();
  });
});

describe("a document sent with Send in chat (#8187)", () => {
  const DOC = "5b1f4b7e-8d2a-4c3e-9f10-2a6b7c8d9e01";
  const sent = (note?: string) =>
    message({
      content: `${recordMentionToken("document", DOC)}${note ? `\n${note}` : ""}`,
    });

  it("names the document and its folder, with Open, for a reader who may open it", () => {
    data.documentRead = {
      key: `document:${DOC}`,
      state: "ok",
      title: "Risk management policy",
      date: null,
      author: null,
      folder: "Exec",
    };
    draw(sent("Read section 4 before Sunday"));
    const row = screen.getByRole("listitem");
    expect(within(row).getByText("Document")).toBeTruthy();
    expect(within(row).getByText("Risk management policy")).toBeTruthy();
    expect(within(row).getByText("Exec")).toBeTruthy();
    expect(
      within(row).getByRole("link", { name: "Open" }).getAttribute("href"),
    ).toContain(DOC);
    // The note the sender typed, drawn with the card, never the token.
    expect(within(row).getByText("Read section 4 before Sunday")).toBeTruthy();
    expect(row.textContent).not.toContain("frapp.live");
  });

  it("says Private document with a lock, never the name, to a reader who can't open it", () => {
    data.documentRead = {
      key: `document:${DOC}`,
      state: "hidden",
      title: null,
      date: null,
      author: null,
    };
    draw(sent());
    const row = screen.getByRole("listitem");
    expect(within(row).getByText("Private document")).toBeTruthy();
    expect(within(row).queryByRole("link")).toBeNull();
    expect(row.querySelector("[data-document-card='hidden']")).not.toBeNull();
  });

  it("says Removed document once it is gone", () => {
    data.documentRead = {
      key: `document:${DOC}`,
      state: "removed",
      title: null,
      date: null,
      author: null,
    };
    draw(sent());
    expect(screen.getByText("Removed document")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open" })).toBeNull();
  });
});

describe("every other card", () => {
  it("keeps its one line", () => {
    draw(
      message({
        kind: "signup",
        content: "Sign up for the car wash",
        payload: { slots: [] },
      }),
    );
    expect(screen.getByText("Sign up for the car wash")).toBeTruthy();
  });

  it("keeps its one line when its payload doesn't read", () => {
    draw(
      message({
        kind: "poll",
        content: "formal date",
        payload: { question: "formal date", options: [] },
      }),
    );
    const row = screen.getByRole("listitem");
    expect(within(row).getByText("formal date")).toBeTruthy();
    expect(
      within(row).queryByRole("radio", { name: /, \d+ votes?, \d+%$/ }),
    ).toBeNull();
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
    const line = screen.getByText(/Sam/);
    expect(line).toHaveTextContent("Sam 🏈");
    expect(emojiSources(line)).toEqual([notoPath("🏈")]);
  });

  it("draws an audit line's actor in Noto, keeping the characters", () => {
    draw(
      message({
        kind: "system_audit",
        payload: { action: "chapter.updated", actor_user_id: "🏈", diff: {} },
      }),
    );
    // The mocked name is "Person <id>", so this actor reads "Person 🏈".
    const line = screen.getByText(/^Person/, { selector: "p" });
    expect(line).toHaveTextContent("Person 🏈");
    expect(emojiSources(line)).toEqual([notoPath("🏈")]);
  });
});

describe("an event that leaves people out, sent here (#8279)", () => {
  const EVENT = "7c2e4b7e-8d2a-4c3e-9f10-2a6b7c8d9e02";
  const sent = (note?: string) =>
    message({
      content: `${recordMentionToken("event", EVENT)}${note ? `\n${note}` : ""}`,
    });

  it("draws the whole event card, from the reader's own read, for a reader it invites", () => {
    data.documentRead = {
      key: `event:${EVENT}`,
      state: "ok",
      title: "Work Week Day 1",
      date: "2027-01-09",
      author: null,
    };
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
    const row = screen.getByRole("listitem");
    expect(within(row).getByText("Work Week Day 1")).toBeTruthy();
    expect(within(row).getByText(/200 points/)).toBeTruthy();
    expect(within(row).getByText("Anything is useful")).toBeTruthy();
    expect(row.textContent).not.toContain("frapp.live");
  });

  it("says Private event with a lock, and nothing of it, to a reader it doesn't invite", () => {
    data.documentRead = {
      key: `event:${EVENT}`,
      state: "hidden",
      title: null,
      date: null,
      author: null,
    };
    data.event = { data: undefined, error: { status: 404 } };
    draw(sent("Anything is useful"));
    const row = screen.getByRole("listitem");
    expect(within(row).getByText("Private event")).toBeTruthy();
    expect(
      within(row).getByText("You aren't invited to this one"),
    ).toBeTruthy();
    expect(row.querySelector("[data-shared-event='hidden']")).not.toBeNull();
    expect(within(row).queryByRole("link")).toBeNull();
    // The sender's note is theirs to share; the event's details aren't.
    expect(within(row).getByText("Anything is useful")).toBeTruthy();
  });

  it("says Removed event once it is gone", () => {
    data.documentRead = {
      key: `event:${EVENT}`,
      state: "removed",
      title: null,
      date: null,
      author: null,
    };
    draw(sent());
    expect(screen.getByText("Removed event")).toBeTruthy();
  });
});
