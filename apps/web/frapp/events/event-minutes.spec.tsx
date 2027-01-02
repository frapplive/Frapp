import { handedEventFormName } from "@repo/chat-core/event-form";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  DraftMinutes,
  EventMinutes,
  MinutesPartPage as MinutesPartData,
  MinutesTaskRow,
  PostedMinutes,
} from "@repo/hooks/event-minutes";
import { Link } from "@repo/ui/web/page-move";
import type { SuggestedTaskCard } from "@repo/hooks/suggested-task-card";
import type { EventPage as EventPageData } from "@repo/hooks/event-page";
import {
  EMPTY_MEETING_CONTENT,
  MINUTES_DRAFT_COPY,
  MINUTES_HEADINGS,
  UNSAVED_CHANGES_WORDS,
  MINUTES_PAGE_COPY,
  MINUTES_PAGE_EDITOR_COPY,
  transcriptTurns,
  type MeetingActionItem,
} from "@repo/validation";
import { setAddress } from "@/tests/address-search-params";
import { goBack, inShell, spotOf } from "@/tests/in-shell";
import { PaneHeader } from "../ui/pane-header";
import { EventPage } from "./event-page";
import { CalendarRecord } from "./calendar-record";
import { MeetingRecord } from "./meeting-record";

/**
 * A past meeting's page once it has minutes (#9147), the author's draft
 * written on it, and a part of the record on its own page (#7287). What each
 * says is `useEventMinutes` and `useMinutesPart`, specified where they live;
 * this proves the page draws them and moves through them. The phone's are
 * `minutes-read.spec.tsx`, `minutes-tasks.spec.tsx`, `minutes-part.spec.tsx`
 * and `suggested-task-card.spec.tsx`.
 */

const state = vi.hoisted(() => ({
  page: { status: "loading" } as unknown,
  minutes: { status: "none" } as unknown,
  notYet: { status: "hidden" } as unknown,
  meeting: undefined as unknown,
  meetingMinutes: { status: "loading" } as unknown,
  meetingPart: { status: "loading" } as unknown,
  people: null as unknown,
  part: { status: "loading" } as unknown,
  card: null as unknown,
  decide: null as ((by: "here" | "elsewhere") => void) | null,
  toast: vi.fn(),
  permissions: [] as string[],
  make: vi.fn(),
  tick: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
// Start minutes is `minutes-start.spec.tsx`'s; it doesn't show here.
// The head's in-place editing is `event-page.spec.tsx`'s; it reads nothing
// here, so the page draws the head as a member reads it.
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => false,
  useReadOnlyNotice: () => null,
}));
vi.mock("@repo/hooks/event-head-edit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-head-edit")>()),
  useEventHeadEdit: () => ({
    ready: false,
    draft: null,
    problem: null,
    pending: null,
    asking: null,
    save: async () => false,
    answer: () => undefined,
    cancel: () => undefined,
    clearProblem: () => undefined,
  }),
}));
// Attachments are `event-attachments.spec.tsx`'s.
vi.mock("./event-attachments", () => ({ EventAttachments: () => null }));
// Recording from the page is `event-recorder.spec.tsx`'s and `event-page.spec.tsx`'s.
vi.mock("./event-recorder", () => ({
  useEventRecorder: () => ({
    capsule: null,
    holding: false,
    underWay: false,
    recording: false,
    dialogs: null,
  }),
}));
// Its popover is `link-meeting.spec.tsx`'s.
vi.mock("../minutes/link-meeting", () => ({
  LinkMeeting: () => <p>Link button</p>,
}));
// The color its meeting's ticket takes: `minutes-ticket.spec.tsx`'s.
vi.mock("@repo/hooks/minutes-ticket", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/minutes-ticket")>();
  return {
    ...real,
    useMinutesTicket: (meeting: Parameters<typeof real.minutesTicketOf>[0]) =>
      real.minutesTicketOf(
        meeting,
        { event_timing: "timed", event_start_date: null, event_end_date: null },
        "sky",
        new Date(2026, 10, 30),
      ),
  };
});
vi.mock("./minutes-start", () => ({
  useMinutesStartButton: () => ({ shown: false, node: null }),
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("next/navigation", async () => {
  const { useAddressSearchParams } =
    await import("@/tests/address-search-params");
  return {
    usePathname: () => {
      useAddressSearchParams();
      return window.location.pathname;
    },
    useRouter: () => ({
      push: (href: string) => window.history.pushState(null, "", href),
      replace: (href: string) => window.history.replaceState(null, "", href),
    }),
    useSearchParams: useAddressSearchParams,
  };
});
// The slot's states while nothing is posted are `minutes-not-yet.spec.tsx`'s;
// here, only that a study session draws no card to start them (#8758).
vi.mock("@repo/hooks/minutes-not-yet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/minutes-not-yet")>()),
  useMinutesNotYet: () => state.notYet,
}));
vi.mock("@repo/hooks/event-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-minutes")>()),
  useEventMinutes: () => state.minutes,
  useMinutesPeople: () => state.people,
  useMinutesPart: () => state.part,
  useMeetingMinutes: () => state.meetingMinutes,
  useMeetingMinutesPart: () => ({
    page: state.meetingPart,
    elsewhere: null,
  }),
}));
// The agenda is `event-agenda.spec.tsx`'s; these events draw none.
vi.mock("@repo/hooks/event-agenda", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-agenda")>()),
  useEventAgenda: () => ({ visible: false }),
}));
vi.mock("@repo/hooks/event-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-page")>()),
  useEventPage: () => state.page,
}));
// The task form's From reads the who directory (#7897).
vi.mock("@repo/hooks/use-who-directory", () => ({
  useWhoDirectory: () => ({ followers: [], sets: "ready" }),
}));
// Nobody is recording these meetings (`event-page.spec.tsx` holds that mark).
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  useEventRecordingNow: () => false,
  useMeeting: () => ({ data: state.meeting, isError: false }),
  // A Not tasks yet row's Assign and Make a task (#6062).
  useMakeActionItemTask: () => ({ mutateAsync: state.make, isPending: false }),
}));
vi.mock("@repo/hooks/use-open-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-open-tasks")>()),
  useCreateOpenTask: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useDeleteEvent: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  // `/events` reads who may open its forms (#7008); none opens here.
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  // To tell's picker (#7531) lists the viewer's conversations.
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-event-excuses", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-excuses")>()),
  useDecideEventExcuse: () => ({ mutate: vi.fn(), isPending: false }),
  useSendEventExcuse: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useEditEventExcuse: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useWithdrawEventExcuse: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ai-suggestions")>()),
  useAcceptAiSuggestion: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-ai-report", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-ai-report")>()),
  useAiReportPolicy: () => ({ data: { keeps_text: true }, isError: false }),
  useReportAi: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
// To tell's picker reads its list in the shared hook
// (`@repo/hooks/use-forward-destinations`, #7062), by its own paths.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannels: () => ({
    data: [
      { id: "c-general", name: "general", type: "PUBLIC", member_ids: [] },
    ],
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    byId: {},
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
// A To tell row's words for a conversation read the chat (#7531).
vi.mock("@repo/hooks/minutes-tell", () => ({
  useMinutesTellLabel: (row: {
    to: { kind: string };
    toLabel: string | null;
  }) => (row.to.kind === "channel" ? "#general" : row.toLabel),
}));
// Ticking one's own task reads the tasks (`task-ticks.spec.tsx`).
vi.mock("@repo/hooks/minutes-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/minutes-page")>()),
  useYoursBoxes:
    () =>
    ({ taskId, title }: { taskId: string | null; title: string }) =>
      taskId
        ? {
            done: false,
            label: `Mark ${title} done`,
            track: "Tick",
            onPress: state.tick,
          }
        : "open",
}));
// The card's rules are `suggested-task-card.spec.ts`'s; this draws it, and the
// forms its suggestion opens.
vi.mock("@repo/hooks/suggested-task-card", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/suggested-task-card")>()),
  useSuggestedTaskCard: () => state.card,
  useMeetingSuggestion: () => {
    const [decided, decide] = useState<"here" | "elsewhere" | null>(null);
    state.decide = decide;
    return state.card
      ? { status: "ready", card: state.card, decided }
      : { status: "gone" };
  },
}));
// The task finder's chapter (2026-12-17): its people, read as the app reads them.
vi.mock("@repo/hooks/task-who-finder", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/task-who-finder")>();
  const { buildWhoDirectory } = await import("@repo/hooks/task-who-picker");
  const directory = buildWhoDirectory({
    viewerUserId: null,
    members: [
      { user_id: "tess", display_name: "Tess Vaughn", role_ids: ["r-rush"] },
      { user_id: "sam", display_name: "Sam Whitlock", role_ids: [] },
    ],
    roles: [{ id: "r-rush", name: "Rush Chair", display_order: 1 }],
  });
  return {
    ...real,
    useTaskWhoChoices: (options: { sets?: boolean; chapter?: boolean } = {}) =>
      real.taskWhoChoicesIn(directory, options),
  };
});
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [
      { kind: "person", id: "tess", name: "Tess Vaughn" },
      { kind: "person", id: "sam", name: "Sam Whitlock" },
    ],
    memberCount: 2,
    nameOf: () => "",
    loading: false,
    failed: false,
  }),
}));
// Who can read the minutes (#7891): the server's answer stood in, read
// through the real view (`minutes-readers.spec.ts` in `@repo/hooks`).
vi.mock("@repo/hooks/minutes-readers", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@repo/hooks/minutes-readers")>();
  const view = actual.minutesReadersView({
    folder: { id: "f-minutes", name: "Minutes / Chapter Meeting" },
    folder_open_to_everyone: false,
    readers_added: ["role:new"],
    total: 44,
    leaves_out: false,
    groups: [
      {
        entry: "role:actives",
        label: "Actives",
        count: 34,
        state: "on_folder",
      },
      { entry: "tier:top", label: "President", count: 1, state: "always" },
      { entry: "role:new", label: "New members", count: 9, state: "added" },
    ],
  });
  return {
    ...actual,
    useMinutesReadersPicker: () => ({
      status: "ready",
      view,
      error: null,
      retry: () => {},
      canChange: false,
      canEditFolder: false,
      row: null,
      resources: null,
      canMove: false,
      saving: false,
      toggle: async () => null,
    }),
    useMinutesReadersView: () => view,
  };
});
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
  Toaster: () => null,
}));
// New event itself is its own spec's (`event-form.spec.tsx`); here only that
// Create event opens it on the card's seed.
vi.mock("./event-form", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./event-form")>()),
  NewEventPane: ({
    seed,
    onCreated,
    settle,
  }: {
    seed?: { key: string };
    onCreated?: (id: string | null) => void;
    settle?: (id: string | null, name: string) => void;
  }) => (
    <div>
      <PaneHeader title="New event" />
      <p>New event on {seed?.key}</p>
      <button
        type="button"
        onClick={() => {
          onCreated?.("e9");
          settle?.("e9", "Rush postering night");
        }}
      >
        Make it
      </button>
    </div>
  ),
}));
vi.mock("./take-attendance", () => ({
  AttendanceMarking: () => <p>Marking attendance</p>,
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("../calendar/calendar-page", () => ({
  CalendarPage: () => <p>Calendar page</p>,
}));

type Ready = Extract<EventPageData, { status: "ready" }>;

const page: Ready = {
  status: "ready",
  answered: true,
  unread: null,
  event: {
    id: "e1",
    name: "Chapter",
    start_time: "2026-11-29T18:00:00Z",
    end_time: "2026-11-29T19:00:00Z",
  } as Ready["event"],
  phase: "past",
  ticket: { color: "plain", picture: "gavel" },
  studySession: false,
  required: false,
  when: { day: "Sunday, November 29", time: "6:48 – 7:48 PM" },
  labels: [{ word: "Chapter meeting", ink: "plain" }],
  description: null,
  attachments: [],
  askSubtitle: "Chapter · Sunday, November 29 · 6:48 PM",
  canEdit: false,
  canUpdateEvents: false,
  canTakeAttendance: false,
  attendanceAction: null,
  attendanceComplete: false,
  count: { words: "43 of 50 came", share: null },
  countComing: null,
  startNow: null,
  excuses: null,
  myExcuse: { kind: "none" },
  peopleFailed: null,
  people: { kind: "invitees", rows: [], count: "0 people" },
};

function task(
  index: number,
  title: string,
  status: "done" | "todo" | "overdue" | null,
  meta: string,
  mine = false,
  taskId: string | null = null,
) {
  return {
    index,
    title,
    meta,
    status,
    faces: [],
    mine,
    taskId,
    item: { text: title, owner_user_id: null, due_date: null },
    makeable: false,
  };
}

type ReadyTasks = Extract<PostedMinutes["tasks"], { status: "ready" }>;

const TASKS: ReadyTasks = {
  status: "ready",
  total: 7,
  open: [
    task(3, "Send the budget", "overdue", "Cy · Overdue", true),
    task(4, "Book the hall", "todo", "Ben · Due Friday, December 11"),
    task(5, "Order shirts", "todo", "Dee"),
    task(6, "Call the caterer", "todo", "Eve"),
    task(7, "Print programs", "todo", "Flo"),
  ],
  overdue: 1,
  done: [task(8, "Book the DJ", "done", "Ada", true, "t8")],
  notTasks: [task(9, "Think about spring", null, "Unassigned · Suggested")],
  mine: 2,
};

/** Its Tasks, on the page of their own. */
const tasksPart = (tasks: PostedMinutes["tasks"] = TASKS): MinutesPartData => ({
  status: "ready",
  meetingId: "m1",
  title: "Tasks",
  subtitle: "Chapter · Sunday, November 29",
  eventName: "Chapter",
  body: { kind: "tasks", tasks },
});

/** Read by an officer who may give tasks (#6062), and the form on the line. */
function makeable(item: Partial<MeetingActionItem> = {}): MinutesPartData {
  const row: MinutesTaskRow = TASKS.notTasks[0]!;
  state.permissions = ["tasks:manage", "members:view"];
  state.meeting = {
    event_id: "e1",
    status: "posted",
    content: {
      action_items: Array.from({ length: row.index + 1 }, (_, index) =>
        index === row.index
          ? { ...row.item, ...item }
          : { ...row.item, text: "Another" },
      ),
    },
  };
  return tasksPart({
    ...TASKS,
    notTasks: [{ ...row, item: { ...row.item, ...item }, makeable: true }],
  });
}

function posted(
  over: Partial<PostedMinutes> = {},
): Extract<EventMinutes, { status: "posted" }> {
  const canEdit = over.canEdit ?? false;
  return {
    status: "posted",
    meeting: {
      id: "m1",
      event_name: "Chapter",
      event_start_time: "2026-11-29T18:00:00Z",
      status: "posted",
      // The minutes' ⋯ reads the meeting's own, as the API sends it.
      can_edit: canEdit,
    } as PostedMinutes["meeting"],
    writtenBy: "Written by Elias Brandt.",
    canEdit,
    inShort: {
      heading: "In short",
      lines: ["Formal moves to Saturday, February 20."],
    },
    yours: [
      {
        index: 0,
        title: "Submit your spring housing form",
        line: "Due Thursday, December 3",
        status: "todo",
        taskId: null,
      },
      {
        index: 1,
        title: "Bring two folding tables",
        line: "Overdue",
        status: "overdue",
        taskId: "t1",
      },
    ],
    comingUp: [
      {
        date: "2026-12-04",
        title: "Power Point Night",
        day: { month: "Dec", date: "4" },
        line: "Friday at 7:00 PM",
        color: "coral",
        eventId: "e2",
      },
      {
        date: "2026-12-09",
        title: "Composite photo retake",
        day: { month: "Dec", date: "9" },
        line: "Wednesday",
        color: "plain",
        eventId: null,
      },
    ],
    canAdd: false,
    decisions: [
      {
        title: "Three people on each kitchen crew",
        text: "Every member takes three or four nights a semester.",
        outcome: "passed",
        vote: { words: "Passed 31 to 5", share: 31 / 36 },
      },
      { title: "A second fridge", text: null, outcome: "failed", vote: null },
      { title: "Twelve new chairs", text: null, outcome: "passed", vote: null },
      { title: "Quieter Sundays", text: null, outcome: "passed", vote: null },
      {
        title: "A brotherhood retreat",
        text: null,
        outcome: "passed",
        vote: null,
      },
    ],
    tabled: [
      {
        text: "Whether seniors keep their parking spots",
        from: "Tabled from Sunday, November 22",
      },
    ],
    parts: [
      { part: "tasks", label: "Tasks", count: "7" },
      { part: "discussion_log", label: "Discussion", count: "20 topics" },
      { part: "transcript", label: "Transcript", count: null },
    ],
    tasks: TASKS,
    ...over,
  };
}

beforeEach(() => {
  state.card = null;
  state.meeting = undefined;
  state.make.mockReset();
  state.tick.mockReset();
  state.permissions = [];
  state.toast.mockReset();
  state.page = page;
  state.minutes = { status: "none" };
  state.notYet = { status: "hidden" };
  state.people = { status: "ready", missed: [], came: [] };
  state.part = { status: "loading" };
  setAddress("/events?event=e1");
});
afterEach(cleanup);

/** The address on screen. */
const at = () => `${window.location.pathname}${window.location.search}`;

/** A form the minutes fill in, which `CalendarRecord` draws as it does them. */
const FORM = /^\/events\?new=.*&minutes=/;

/**
 * The meeting beside Calendar, as the shell draws it, with the forms its
 * minutes fill in. What else its presses open is a page that only says its
 * address.
 */
const beside = (on = "/events?event=e1", form?: "narrow") =>
  inShell({
    at: on,
    form,
    draw: ({ address }) =>
      address.startsWith("/meetings/") ? (
        <MeetingRecord />
      ) : address.startsWith("/events?event=e1") || FORM.test(address) ? (
        <CalendarRecord />
      ) : (
        <p>{address}</p>
      ),
  });

/** The press with this name, whatever it is drawn as. */
const row = (name: RegExp | string) => screen.getByRole("button", { name });

describe("a meeting's minutes on its event page", () => {
  it("keeps the agenda and People as they were when there are no minutes", () => {
    render(<EventPage eventId="e1" />);
    expect(screen.queryByText("In short")).toBeNull();
    expect(screen.getByText("43 of 50 came")).toBeTruthy();
  });

  it("reads In short, the reader's own, what is coming up, then what was decided and put off", () => {
    state.minutes = posted();
    const { container } = render(<EventPage eventId="e1" />);
    // Nothing to switch between: it is one page.
    expect(screen.queryByRole("tablist")).toBeNull();
    const words = container.textContent ?? "";
    const order = [
      "In short",
      "Formal moves to Saturday, February 20.",
      MINUTES_HEADINGS.yours,
      "Submit your spring housing form",
      MINUTES_HEADINGS.comingUp,
      "Power Point Night",
      MINUTES_HEADINGS.decided,
      "Every member takes three or four nights a semester.",
      "Passed 31 to 5",
      MINUTES_HEADINGS.tabled,
      "Tabled from Sunday, November 22",
      "Discussion",
      "Written by Elias Brandt.",
    ].map((line) => words.indexOf(line));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("ends with who wrote them and who can read them, in full on a press (#7891)", async () => {
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    await userEvent.click(row(/^Written by Elias Brandt\./));
    expect(
      screen.getByText("44 can read: Actives, President, + New members"),
    ).toBeTruthy();
  });

  it("opens the task one of the reader's own became, and ticks it where it is", async () => {
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    // On its page in Calendar (3A8), not today's Activity.
    expect(
      screen
        .getByRole("link", { name: /^Bring two folding tables/ })
        .getAttribute("href"),
    ).toBe("/events?task=t1");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Mark Bring two folding tables done",
      }),
    );
    expect(state.tick).toHaveBeenCalled();
    // One that never became a task has nothing to open.
    expect(
      screen.queryByRole("link", { name: /^Submit your spring/ }),
    ).toBeNull();
  });

  it("opens a coming date's event, and offers Add on one with none only to who may make it", async () => {
    state.minutes = posted();
    const { unmount } = render(<EventPage eventId="e1" />);
    expect(
      screen
        .getByRole("link", { name: "Power Point Night, Friday at 7:00 PM" })
        .getAttribute("href"),
    ).toContain("e2");
    const add = MINUTES_PAGE_COPY.addLabel("Composite photo retake");
    expect(screen.queryByRole("button", { name: add })).toBeNull();
    unmount();
    state.minutes = posted({ canAdd: true });
    render(<EventPage eventId="e1" />);
    expect(
      screen.queryByRole("button", {
        name: MINUTES_PAGE_COPY.addLabel("Power Point Night"),
      }),
    ).toBeNull();
    await userEvent.click(row(add));
    expect(at()).toBe("/events?new=1&day=2026-12-09");
    expect(handedEventFormName("2026-12-09")).toBe("Composite photo retake");
  });

  it("shows three decisions, then all of them", async () => {
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    expect(screen.queryByText("A brotherhood retreat")).toBeNull();
    await userEvent.click(row(MINUTES_PAGE_COPY.showAll(5)));
    expect(screen.getByText("A brotherhood retreat")).toBeTruthy();
    await userEvent.click(row(MINUTES_PAGE_COPY.showFewer));
    expect(screen.queryByText("A brotherhood retreat")).toBeNull();
  });

  it("opens each other part of the record off its row, and People off how many came", async () => {
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("20 topics")).toBeTruthy();
    await userEvent.click(row(/^Transcript/));
    // At an address of its own, to be read beside the minutes.
    expect(at()).toBe("/meetings/m1/transcript");
    act(() => setAddress("/events?event=e1"));
    // The count is People's way in, so there is no row for it too.
    expect(screen.queryByRole("button", { name: "People" })).toBeNull();
    await userEvent.click(row("43 of 50 came"));
    expect(at()).toBe("/events?event=e1&part=people");
  });

  it("draws no People row while how many came is being read", () => {
    state.minutes = posted();
    state.page = { ...page, count: null, countComing: "coming" };
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("20 topics")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "People" })).toBeNull();
  });

  it("gives People a row while nobody was marked", async () => {
    state.minutes = posted();
    state.page = { ...page, count: null };
    render(<EventPage eventId="e1" />);
    await userEvent.click(row("People"));
    expect(at()).toBe("/events?event=e1&part=people");
  });

  it.each([
    ["tab=tasks", "tasks"],
    ["tab=people", "people"],
    ["attend=1", "people"],
  ])("takes an old address's %s on to its page", async (old, part) => {
    state.minutes = posted();
    setAddress(`/events?event=e1&${old}`);
    render(<EventPage eventId="e1" />);
    await waitFor(() => expect(at()).toBe(`/events?event=e1&part=${part}`));
  });

  it("goes to People from an old Take attendance link pressed with the meeting on screen", async () => {
    state.minutes = posted();
    inShell({
      at: "/events?event=e1",
      draw: ({ address }) =>
        address === "/events" ? (
          <Link href="/events?event=e1&attend=1">Who was there</Link>
        ) : (
          <CalendarRecord />
        ),
    });
    expect(screen.getByText("In short")).toBeTruthy();
    await userEvent.click(screen.getByText("Who was there"));
    await waitFor(() => expect(at()).toBe("/events?event=e1&part=people"));
  });

  it("stays on the meeting for an old address to a part it doesn't have", async () => {
    state.minutes = posted({ parts: [] });
    setAddress("/events?event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    await waitFor(() => expect(at()).toBe("/events?event=e1"));
  });

  it.each([
    ["tab=people", "the draft behind it", { reading: true }],
    ["attend=1", "the draft behind it", { reading: true }],
    ["tab=people", "the event's own list", { fromList: true }],
    ["attend=1", "the event's own list", { fromList: true }],
  ])(
    "takes a link's %s on to People's page once %s is read",
    async (old, _what, still) => {
      state.minutes = { status: "none", ...still };
      setAddress(`/events?event=e1&${old}`);
      const { rerender } = render(<EventPage eventId="e1" />);
      state.minutes = draftMinutes([]);
      rerender(<EventPage eventId="e1" />);
      await waitFor(() => expect(at()).toBe("/events?event=e1&part=people"));
    },
  );

  it("leaves someone reading People there when minutes land later", async () => {
    state.minutes = { status: "none" };
    setAddress("/events?event=e1&tab=people");
    const { rerender } = render(<EventPage eventId="e1" />);
    state.minutes = posted();
    rerender(<EventPage eventId="e1" />);
    expect(screen.getByText("In short")).toBeTruthy();
    expect(at()).not.toContain("part=");
  });

  it("offers Edit minutes in the ⋯ only to whoever may edit them", async () => {
    state.minutes = posted();
    const { unmount } = render(<EventPage eventId="e1" />);
    // Any reader may send them to a channel (#7285); only an editor edits.
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    expect(
      screen.getByRole("menuitem", { name: /Send minutes in chat/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /Edit minutes/ })).toBeNull();
    unmount();
    state.minutes = posted({ canEdit: true });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: /Edit minutes/ }),
    );
    expect(at()).toBe("/events?minutes=m1");
  });

  it("offers no minutes to start at a study session", () => {
    state.notYet = {
      status: "start",
      meetingId: null,
      role: "author",
      authorName: null,
    };
    const { rerender } = render(<EventPage eventId="e1" />);
    expect(
      screen.getByRole("button", { name: "Take meeting notes" }),
    ).toBeTruthy();
    state.page = { ...page, studySession: true };
    rerender(<EventPage eventId="e1" />);
    expect(screen.getByText("43 of 50 came")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Take meeting notes" }),
    ).toBeNull();
  });

  it("says so when the minutes can't be read, and keeps the event", () => {
    state.minutes = {
      status: "error",
      error: new Error("offline"),
      retrying: false,
      retry: vi.fn(),
    };
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Couldn't load the minutes")).toBeTruthy();
    expect(screen.getByText("43 of 50 came")).toBeTruthy();
  });
});

const transcript = (text: string): MinutesPartData => ({
  status: "ready",
  meetingId: "m1",
  title: "Transcript",
  subtitle: "Chapter · Sunday, November 29 · 2 voices",
  eventName: "Chapter",
  body: {
    kind: "transcript",
    turns: transcriptTurns(text),
    speakers: new Map([["Elias Brandt", { userId: "u1", avatarUrl: null }]]),
  },
});

describe("a part of the minutes on its own page", () => {
  it("opens from the address in place of the event", () => {
    setAddress("/events?event=e1&part=announcements");
    state.part = {
      status: "ready",
      meetingId: "m1",
      title: "Announcements",
      subtitle: "Chapter · Sunday, November 29",
      eventName: "Chapter",
      body: {
        kind: "lines",
        lines: [
          { kind: "point", depth: 0, text: "Housing forms are due Thursday" },
          { kind: "line", head: "Treasurer", text: "dues are open" },
        ],
      },
    };
    render(<CalendarRecord />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Announcements" }),
    ).toBeTruthy();
    expect(screen.getByText("Housing forms are due Thursday")).toBeTruthy();
    expect(screen.getByText("Treasurer:", { exact: false })).toBeTruthy();
  });

  it("ignores a part it doesn't know, and opens the event", () => {
    setAddress("/events?event=e1&part=decisions");
    render(<CalendarRecord />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Chapter" }),
    ).toBeTruthy();
  });

  it("reads Discussion by topic", () => {
    setAddress("/events?event=e1&part=discussion_log");
    state.part = {
      status: "ready",
      meetingId: "m1",
      title: "Discussion",
      subtitle: "Chapter · Sunday, November 29",
      eventName: "Chapter",
      body: {
        kind: "topics",
        topics: [
          {
            title: "Kitchen crews",
            lines: [{ kind: "point", depth: 0, text: "Three on a crew" }],
          },
        ],
      },
    };
    render(<CalendarRecord />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Kitchen crews" }),
    ).toBeTruthy();
    expect(screen.getByText("Three on a crew")).toBeTruthy();
  });

  it("finds in the transcript, marking the words, and says when nothing matches", async () => {
    setAddress("/events?event=e1&part=transcript");
    state.part = transcript(
      "Elias Brandt: Next is kitchen crews.\nSpeaker 4: Does that mean more nights?",
    );
    render(<CalendarRecord />);
    expect(
      screen.getByText("Chapter · Sunday, November 29 · 2 voices"),
    ).toBeTruthy();
    // A named member leads with a face; a numbered voice is a chip.
    expect(screen.getByRole("img", { name: "Elias Brandt" })).toBeTruthy();
    expect(screen.getByText("Speaker 4")).toBeTruthy();

    const find = screen.getByPlaceholderText("Search the transcript");
    await userEvent.type(find, "kitchen");
    expect(screen.queryByText("Speaker 4")).toBeNull();
    expect(screen.getByText("kitchen", { selector: "mark" })).toBeTruthy();

    await userEvent.clear(find);
    await userEvent.type(find, "parking");
    expect(screen.getByText("No lines say “parking”")).toBeTruthy();
  });

  it("goes back to the meeting with its back arrow", async () => {
    setAddress("/events?event=e1&part=transcript");
    state.part = transcript("Speaker 1: Hello.");
    render(<CalendarRecord />);
    await userEvent.click(
      screen.getByRole("button", { name: /Back to Chapter/ }),
    );
    expect(at()).toBe("/events?event=e1");
  });

  it("says when the part isn't in these minutes", () => {
    setAddress("/events?event=e1&part=old_business");
    state.part = { status: "gone" };
    render(<CalendarRecord />);
    expect(
      screen.getByText("This part of the minutes isn't here."),
    ).toBeTruthy();
  });
});

describe("a posted meeting's Tasks and People (3B3)", () => {
  it("lists open, done and not-yet-task items, three at a time", async () => {
    state.part = tasksPart();
    setAddress("/events?event=e1&part=tasks");
    render(<CalendarRecord />);
    expect(screen.getByText("5 · 1 overdue")).toBeTruthy();
    expect(screen.getByText("Send the budget")).toBeTruthy();
    expect(screen.queryByText("Print programs")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 5" }));
    expect(screen.getByText("Print programs")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Book the DJ, Ada" })
        .getAttribute("href"),
    ).toBe("/events?task=t8");
    // A row the marks give no task id doesn't open.
    expect(screen.queryByRole("link", { name: "Send the budget" })).toBeNull();
    expect(screen.getByText("Unassigned · Suggested")).toBeTruthy();
  });

  it("shows All or Mine off the word in the list's heading, never a switcher over it", async () => {
    state.part = tasksPart();
    setAddress("/events?event=e1&part=tasks");
    render(<CalendarRecord />);
    await userEvent.click(row("Whose tasks, All"));
    await userEvent.click(screen.getByRole("option", { name: /Mine/ }));
    expect(screen.getByText("Send the budget")).toBeTruthy();
    expect(screen.queryByText("Book the hall")).toBeNull();
    expect(screen.queryByText("Think about spring")).toBeNull();
    await userEvent.click(row("Whose tasks, Mine"));
    await userEvent.click(screen.getByRole("option", { name: /All/ }));
    expect(screen.getByText("Book the hall")).toBeTruthy();
  });

  it("reads Not tasks yet rows only, for a member who can't give tasks (#6062)", () => {
    state.part = tasksPart();
    setAddress("/events?event=e1&part=tasks");
    render(<CalendarRecord />);
    expect(screen.getByText("Think about spring")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Assign Think about spring/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "Make a task of Think about spring",
      }),
    ).toBeNull();
  });

  it("makes nothing when Assign is left without Done (#6062)", async () => {
    state.part = makeable();
    setAddress("/events?event=e1&part=tasks");
    render(<CalendarRecord />);
    await userEvent.click(
      screen.getByRole("button", { name: /Assign Think about spring/ }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Tess Vaughn" }),
    );
    await userEvent.keyboard("{Escape}");
    expect(state.make).not.toHaveBeenCalled();
    // The picks went with it: Done now has nobody to send.
    await userEvent.click(
      screen.getByRole("button", { name: /Assign Think about spring/ }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }),
    );
    expect(state.make).not.toHaveBeenCalled();
  });

  it("assigns a Not tasks yet row to the people ticked once the finder closes (#6062)", async () => {
    state.part = makeable();
    setAddress("/events?event=e1&part=tasks");
    state.make.mockResolvedValue({
      index: 9,
      task: { id: "t9", who: { assignee_ids: ["tess"] } },
    });
    render(<CalendarRecord />);
    // Only the row never made a task offers it.
    expect(
      screen.queryByRole("button", { name: /Assign Send the budget/ }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: /Assign Think about spring/ }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Tess Vaughn" }),
    );
    // A tick alone sends nothing: several can be picked first.
    expect(state.make).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }),
    );
    await waitFor(() =>
      expect(state.make).toHaveBeenCalledWith({
        meetingId: "m1",
        index: 9,
        body: { text: "Think about spring", assignee_ids: ["tess"] },
      }),
    );
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Task created" }),
      ),
    );
  });

  it("says when the item was already a task for someone else (#6062)", async () => {
    state.part = makeable();
    setAddress("/events?event=e1&part=tasks");
    state.make.mockResolvedValue({
      index: 9,
      task: { id: "t9", who: { assignee_ids: ["sam"] } },
    });
    render(<CalendarRecord />);
    await userEvent.click(
      screen.getByRole("button", { name: /Assign Think about spring/ }),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Tess Vaughn" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }),
    );
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "This action item is already a task.",
        }),
      ),
    );
  });

  it("makes a task from the row's button on New task's form, saved through the minutes (#6062)", async () => {
    // The minutes' day stands even once it has passed (2020: always past).
    const owner = "6f1d2c3b-4a59-4e68-8f77-0a1b2c3d4e5f";
    state.part = makeable({ owner_user_id: owner, due_date: "2020-12-18" });
    state.make.mockResolvedValue({
      index: 9,
      task: { id: "t9", who: { assignee_ids: [owner] } },
    });
    beside("/events?event=e1&part=tasks");
    await userEvent.click(row("Make a task of Think about spring"));
    expect(screen.getByRole("heading", { name: "Make a task" })).toBeTruthy();
    expect(
      (screen.getByRole("textbox", { name: "Task name" }) as HTMLInputElement)
        .value,
    ).toBe("Think about spring");
    // Only what the route carries: no Proof, Repeats or Details.
    expect(screen.queryByText("Proof")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Details" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() =>
      expect(state.make).toHaveBeenCalledWith({
        meetingId: "m1",
        index: 9,
        body: {
          text: "Think about spring",
          assignee_ids: [owner],
          title: "Think about spring",
          due_date: "2020-12-18",
        },
      }),
    );
    // Back on the meeting's Tasks.
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Make a task" })).toBeNull(),
    );
    expect(at()).toBe("/events?event=e1&part=tasks");
  });

  it("shows a reader who came and who didn't", () => {
    state.minutes = posted();
    state.people = {
      status: "ready",
      missed: [
        {
          userId: "u3",
          name: "Sam Whitlock",
          avatarUrl: null,
          status: "excused",
        },
      ],
      came: [
        { userId: "u1", name: "Marcus Hale", avatarUrl: null, status: "here" },
        { userId: "u2", name: "Jordan Ellis", avatarUrl: null, status: "late" },
      ],
    };
    setAddress("/events?event=e1&part=people");
    render(<CalendarRecord />);
    expect(screen.getByText("Didn't come")).toBeTruthy();
    expect(screen.getByText("Came")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Late" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Excused" })).toBeTruthy();
    expect(screen.queryByText("Who's coming")).toBeNull();
    expect(screen.queryByText("Marking attendance")).toBeNull();
  });

  it("says nothing about tasks until their marks are read", () => {
    state.part = tasksPart({ status: "loading" });
    setAddress("/events?event=e1&part=tasks");
    render(<CalendarRecord />);
    expect(screen.getByLabelText("Loading the tasks")).toBeTruthy();
    expect(screen.queryByText(/· Suggested/)).toBeNull();
  });

  it("says the tasks couldn't load, with a retry", async () => {
    const retry = vi.fn();
    state.part = tasksPart({
      status: "error",
      error: undefined,
      retrying: false,
      retry,
    });
    setAddress("/events?event=e1&part=tasks");
    render(<CalendarRecord />);
    expect(screen.getByText("Couldn't load these tasks")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(retry).toHaveBeenCalled();
  });

  it("cuts People at eight, then Show all", async () => {
    state.minutes = posted();
    state.people = {
      status: "ready",
      missed: [],
      came: Array.from({ length: 10 }, (_, n) => ({
        userId: `u${n}`,
        name: `Member ${n}`,
        avatarUrl: null,
        status: "here",
      })),
    };
    setAddress("/events?event=e1&part=people");
    render(<CalendarRecord />);
    expect(screen.getByText("Member 7")).toBeTruthy();
    expect(screen.queryByText("Member 8")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 10" }));
    expect(screen.getByText("Member 9")).toBeTruthy();
  });

  it("gives the taker People to mark attendance in, with no Edit attendance row (Paul, 2026-12-14)", () => {
    state.minutes = posted();
    state.page = {
      ...page,
      phase: "past",
      attendanceAction: "Edit attendance",
      count: { words: "2 of 4 came", share: null },
    };
    // `useMinutesPeople` reads nothing for the taker.
    state.people = null;
    setAddress("/events?event=e1&part=people");
    render(<CalendarRecord />);
    expect(screen.getByText("Marking attendance")).toBeTruthy();
    expect(screen.queryByText("Didn't come")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Edit attendance/ }),
    ).toBeNull();
  });

  it("keeps the event's own people where the chapter shows readers no attendance", () => {
    state.minutes = posted();
    state.people = null;
    setAddress("/events?event=e1&part=people");
    render(<CalendarRecord />);
    expect(screen.getByText("Who's coming")).toBeTruthy();
  });
});

/** The author's own draft (3B7), with an editor to change it. */
function draftMinutes(
  items: MeetingActionItem[],
  editor: Partial<DraftMinutes["editor"]> = {},
): EventMinutes {
  const meeting = {
    ...posted().meeting,
    event_id: "e1",
    status: "draft",
    can_edit: true,
  } as DraftMinutes["meeting"];
  return {
    status: "draft",
    meeting,
    parts: [],
    editor: {
      meeting,
      draft: {
        meeting_type: "chapter",
        other_label: "",
        content: { ...EMPTY_MEETING_CONTENT, action_items: items },
      },
      isDraft: true,
      dirty: false,
      stale: false,
      saving: false,
      posting: false,
      savedAt: null,
      failure: null,
      edit: vi.fn(),
      addRow: vi.fn(),
      post: vi.fn(async () => true),
      loadTheirs: vi.fn(async () => true),
      save: vi.fn(async () => null),
      saveReaders: vi.fn(async () => true),
      ...editor,
    } as unknown as DraftMinutes["editor"],
  };
}

const item = (patch: Partial<MeetingActionItem>): MeetingActionItem => ({
  text: "Book the hall",
  owner_user_id: null,
  due_date: null,
  ...patch,
});

describe("the author's own draft, written on its meeting's page (3B7)", () => {
  const items = [
    item({
      text: "Send the housing form",
      owner_user_id: "tess",
      due_date: "2026-11-30",
    }),
    item({ text: "Submit your housing form", audience: "invited" }),
    item({ text: "Ask the university about a washer" }),
  ];

  it("says it is a draft beside Post minutes, and needs no Edit of its own", async () => {
    state.minutes = draftMinutes(items);
    state.page = { ...page, canEdit: true };
    state.permissions = ["*"];
    render(<EventPage eventId="e1" />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText(/^Draft/)).toBeTruthy();
    expect(row("Post minutes")).toBeTruthy();
    expect(screen.getByText("43 of 50 came")).toBeTruthy();
    expect(
      screen.getAllByRole("textbox", { name: "In short" }).length,
    ).toBeGreaterThan(0);
    // They are already open to type in.
    await userEvent.click(row("More for Chapter"));
    expect(screen.queryByRole("menuitem", { name: /Edit minutes/ })).toBeNull();
  });

  it("lists its tasks where they are typed, and says how many have nobody yet (Paul, 2026-12-14)", () => {
    state.minutes = draftMinutes(items);
    render(<EventPage eventId="e1" />);
    const count = screen.getByText(MINUTES_DRAFT_COPY.needSomeone(1));
    expect(count.className).toContain("--tone-warn");
    expect(
      screen
        .getAllByRole("textbox", { name: /^Action item \d/ })
        .map((field) => (field as HTMLTextAreaElement).value),
    ).toEqual(items.map(({ text }) => text));
    for (const name of [
      // Named as the roster names them (this spec's roster names each by id).
      "Who Send the housing form is for, tess",
      "Who Submit your housing form is for, Everyone invited",
      "Who Ask the university about a washer is for, Add someone",
      "When Ask the university about a washer is due, Add a date",
    ]) {
      expect(row(name)).toBeTruthy();
    }
  });

  it("saves a name, new words and a removal through the draft's own edit", async () => {
    const edit = vi.fn();
    state.minutes = draftMinutes(items, { edit });
    render(<EventPage eventId="e1" />);
    await userEvent.click(
      row("Who Ask the university about a washer is for, Add someone"),
    );
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Sam Whitlock" }),
    );
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [
        items[0],
        items[1],
        {
          ...items[2],
          owner_user_id: "sam",
          assignee_ids: null,
          audience: null,
        },
      ],
    });
    fireEvent.change(screen.getByDisplayValue("Send the housing form"), {
      target: { value: "Send both housing forms" },
    });
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [
        { ...items[0], text: "Send both housing forms" },
        items[1],
        items[2],
      ],
    });
    await userEvent.click(row("More for Send the housing form"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [items[1], items[2]],
    });
  });

  it("posts, says so, and stays where it is", async () => {
    const post = vi.fn(async () => true);
    state.minutes = draftMinutes(items, { post });
    render(<EventPage eventId="e1" />);
    await userEvent.click(row("Post minutes"));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(state.toast).toHaveBeenCalledWith({
      line: MINUTES_PAGE_EDITOR_COPY.postedToast,
    });
    expect(at()).toBe("/events?event=e1");
  });

  it("says nothing when the post didn't land", async () => {
    const post = vi.fn(async () => false);
    state.minutes = draftMinutes(items, { post });
    render(<EventPage eventId="e1" />);
    await userEvent.click(row("Post minutes"));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("asks before its X lets go of words someone else's save kept from saving", async () => {
    const { discard, keep, title } = UNSAVED_CHANGES_WORDS;
    const revert = vi.fn();
    state.minutes = draftMinutes(items, { stale: true, unsent: true, revert });
    beside();
    const back = screen.getByRole("button", { name: "Close Chapter" });
    await userEvent.click(back);
    expect(at()).toBe("/events?event=e1");
    expect(screen.getByText(title)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: keep }));
    expect(revert).not.toHaveBeenCalled();
    await userEvent.click(back);
    await userEvent.click(screen.getByRole("button", { name: discard }));
    expect(revert).toHaveBeenCalled();
    expect(at()).toBe("/events");
  });

  it("leaves by Escape without asking: the words are kept", async () => {
    const revert = vi.fn();
    state.minutes = draftMinutes(items, { stale: true, unsent: true, revert });
    beside();
    await userEvent.keyboard("{Escape}");
    expect(at()).toBe("/events");
    expect(revert).not.toHaveBeenCalled();
  });

  it("says someone else saved, and offers their version", async () => {
    const loadTheirs = vi.fn(async () => true);
    state.minutes = draftMinutes(items, { stale: true, loadTheirs });
    render(<EventPage eventId="e1" />);
    await userEvent.click(row(/Load their version/));
    expect(loadTheirs).toHaveBeenCalled();
  });
});

describe("a draft's To tell (#7531)", () => {
  const told = (patch: Partial<NonNullable<MeetingActionItem["tell"]>>) =>
    item({
      text: "Tell Sam the retreat moved",
      tell: {
        message: "The retreat moved to Saturday.",
        to_user_id: null,
        to_channel_id: null,
        ...patch,
      },
    });
  const items = [
    item({ text: "Send the housing form", owner_user_id: "tess" }),
    told({}),
    told({ message: "Dues are due Friday.", to_channel_id: "c-general" }),
  ];
  const unsent = 'Who gets "The retreat moved to Saturday.", Pick who to tell';

  it("lists the messages before the tasks, each with who it goes to", () => {
    state.minutes = draftMinutes(items);
    render(<EventPage eventId="e1" />);
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((node) => node.textContent);
    expect(headings.indexOf("To tell")).toBeGreaterThan(-1);
    expect(headings.indexOf("To tell")).toBeLessThan(headings.indexOf("Tasks"));
    expect(row(unsent)).toBeTruthy();
    expect(row('Who gets "Dues are due Friday.", #general')).toBeTruthy();
    // A message is not a task: it has no who or date pills.
    expect(screen.queryByRole("button", { name: /^Who Tell Sam/ })).toBeNull();
  });

  it("sends it to a member or a channel picked from Forward's picker", async () => {
    const edit = vi.fn();
    state.minutes = draftMinutes(items, { edit });
    render(<EventPage eventId="e1" />);
    const pick = async (name: string) => {
      await userEvent.click(row(unsent));
      await userEvent.click(
        within(screen.getByRole("dialog", { name: "Who to tell" })).getByRole(
          "option",
          { name },
        ),
      );
    };
    await pick("Sam Whitlock");
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [
        items[0],
        {
          ...items[1],
          tell: { ...items[1]!.tell, to_user_id: "sam", to_channel_id: null },
        },
        items[2],
      ],
    });
    // The pick stays on the card, so the focus goes back to its pill.
    await waitFor(() => expect(document.activeElement).toBe(row(unsent)));
    await pick("general");
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [
        items[0],
        {
          ...items[1],
          tell: {
            ...items[1]!.tell,
            to_user_id: null,
            to_channel_id: "c-general",
          },
        },
        items[2],
      ],
    });
  });

  it("takes the message's words where they stand, and makes it a task or removes it from the ⋯", async () => {
    const edit = vi.fn();
    state.minutes = draftMinutes(items, { edit });
    render(<EventPage eventId="e1" />);
    const [field] = screen.getAllByRole("textbox", {
      name: MINUTES_DRAFT_COPY.message,
    });
    fireEvent.change(field!, {
      target: { value: "Retreat is Saturday now. " },
    });
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [
        items[0],
        {
          ...items[1],
          tell: { ...items[1]!.tell, message: "Retreat is Saturday now. " },
        },
        items[2],
      ],
    });
    // Cleared, it is nothing to send, never the words it had.
    fireEvent.change(field!, { target: { value: "" } });
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [
        items[0],
        { ...items[1], tell: { ...items[1]!.tell, message: "" } },
        items[2],
      ],
    });
    const choose = async (name: string) => {
      await userEvent.click(row("More for The retreat moved to Saturday."));
      await userEvent.click(screen.getByRole("menuitem", { name }));
    };
    await choose("Make it a task");
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [items[0], { ...items[1], tell: null }, items[2]],
    });
    await choose("Remove");
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [items[0], items[2]],
    });
  });
});

function card(patch: Partial<SuggestedTaskCard> = {}): SuggestedTaskCard {
  return {
    at: 0,
    count: 3,
    item: {
      id: "s1",
      task: { title: "Bring two folding tables", description: null },
    } as SuggestedTaskCard["item"],
    title: "Bring two folding tables",
    context: "For Power Point Night.",
    who: { kind: "people", userIds: ["tess", "sam"] },
    whoLabel: "Tess Vaughn and Sam Whitlock",
    whoGuessed: false,
    due: "2026-12-04",
    dueGuessed: false,
    flagged: false,
    busy: false,
    creating: false,
    kind: "task",
    setKind: vi.fn(),
    canEvent: true,
    eventName: "Folding tables",
    eventDay: null,
    eventDayGuessed: false,
    pickEventDay: vi.fn(),
    eventTime: null,
    pickEventTime: vi.fn(),
    eventSeed: vi.fn(() => ({
      key: "suggestion-event:s1",
      draft: {} as ReturnType<SuggestedTaskCard["eventSeed"]>["draft"],
    })),
    match: null,
    canAgenda: true,
    previous: null,
    next: vi.fn(),
    pickWho: vi.fn(),
    pickDue: vi.fn(),
    guessed: undefined,
    create: vi.fn(async () => ({ ok: true as const, line: "Task created" })),
    createWith: vi.fn(),
    dismiss: vi.fn(async () => null),
    alreadyDone: vi.fn(async () => null),
    toAgenda: vi.fn(),
    sameAsMatch: vi.fn(async () => ({ ok: true as const, line: "Noted" })),
    madeEvent: vi.fn(async () => ({ ok: true as const, line: "Created" })),
    ...patch,
  };
}

describe("the suggested-task card on posted minutes (3B7)", () => {
  it("draws nothing with nothing waiting", () => {
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    expect(
      screen.queryByRole("region", { name: "Suggested tasks" }),
    ).toBeNull();
  });

  it("names everyone the minutes named, one at a time, and creates it as shown", async () => {
    const shown = card();
    state.card = shown;
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    const region = screen.getByRole("region", { name: "Suggested tasks" });
    expect(within(region).getByText("1 of 3")).toBeTruthy();
    expect(within(region).getByText("For Power Point Night.")).toBeTruthy();
    expect(
      within(region).getByRole("button", {
        // Named as the roster names them (this spec's roster names each by id).
        name: "Who Bring two folding tables is for, tess and sam",
      }),
    ).toBeTruthy();
    await userEvent.click(
      within(region).getByRole("button", { name: "Next suggestion" }),
    );
    expect(shown.next).toHaveBeenCalled();
    await userEvent.click(
      within(region).getByRole("button", { name: "Create task" }),
    );
    await waitFor(() => expect(shown.create).toHaveBeenCalled());
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Task created" }),
    );
  });

  it("gives it to a role picked on the card's who, and names it (2026-12-17)", async () => {
    const shown = card();
    state.card = shown;
    state.minutes = posted();
    const { unmount } = render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Who Bring two folding tables is for, tess and sam",
      }),
    );
    expect(screen.getByText("Roles and tiers")).toBeTruthy();
    await userEvent.click(screen.getByRole("checkbox", { name: /Rush Chair/ }));
    expect(shown.pickWho).toHaveBeenCalledWith({
      kind: "set",
      set: { kind: "role", id: "r-rush" },
    });
    unmount();
    state.card = card({
      who: { kind: "set", set: { kind: "role", id: "r-rush" } },
      whoLabel: null,
    });
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByRole("button", {
        name: "Who Bring two folding tables is for, Everyone in Rush Chair",
      }),
    ).toBeTruthy();
  });

  it("reads Everyone invited, and dashes Frapp's guess", () => {
    state.card = card({
      who: { kind: "invited" },
      whoLabel: "Everyone invited",
      due: "2026-12-06",
      dueGuessed: true,
    });
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByRole("button", {
        name: "Who Bring two folding tables is for, Everyone invited",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: /^Suggested: a week after the meeting/,
      }).className,
    ).toContain("--dash-page");
  });

  it("dismisses from the ⋯, and opens the task form to change it first", async () => {
    const shown = card();
    state.card = shown;
    state.minutes = posted();
    state.permissions = ["tasks:manage", "members:view"];
    beside();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bring two folding tables" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Dismiss" }));
    expect(shown.dismiss).toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bring two folding tables" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Change before creating" }),
    );
    expect(screen.getByRole("heading", { name: "New task" })).toBeTruthy();
    expect(
      (screen.getByRole("textbox", { name: "Task name" }) as HTMLInputElement)
        .value,
    ).toBe("Bring two folding tables");
  });

  it("takes a finished job off from the ⋯, and says so when it couldn't", async () => {
    const line = "Couldn't dismiss the suggestion";
    const shown = card({
      alreadyDone: vi.fn(async () => ({
        ok: false as const,
        line,
        detail: "Try again.",
      })),
    });
    state.card = shown;
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bring two folding tables" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Already done" }),
    );
    expect(shown.alreadyDone).toHaveBeenCalled();
    expect(shown.dismiss).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: `${line}. Try again.` }),
      ),
    );
  });

  it("greys the ⋯ rows that decide it while a press is on its way", async () => {
    state.card = card({ busy: true, canAgenda: true });
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bring two folding tables" }),
    );
    for (const name of [
      "Change before creating",
      "Add to next meeting's agenda",
      "Already done",
      "Dismiss",
    ]) {
      expect(
        screen.getByRole("menuitem", { name }).getAttribute("aria-disabled"),
      ).toBe("true");
    }
  });

  it("keeps Everyone invited when Change before creating opens the form (#7533)", async () => {
    state.card = card({
      who: { kind: "invited" },
      whoLabel: "Everyone invited",
    });
    state.minutes = posted();
    state.permissions = ["tasks:manage", "members:view"];
    beside();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bring two folding tables" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Change before creating" }),
    );
    expect(
      screen.getByRole("button", { name: "Remove Everyone invited" }),
    ).toBeTruthy();
  });

  it("sends it to the next meeting's agenda, with Undo in the toast", async () => {
    const undo = vi.fn(async () => ({
      ok: true as const,
      line: "Put back in suggested tasks",
    }));
    const shown = card({
      toAgenda: vi.fn(async () => ({
        ok: true as const,
        line: "Added to Chapter, Sunday, December 13",
        detail: null,
        meetingId: "e9",
        undo,
      })),
    });
    state.card = shown;
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bring two folding tables" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Add to next meeting's agenda" }),
    );
    await waitFor(() => expect(state.toast).toHaveBeenCalled());
    const said = state.toast.mock.calls.at(-1)![0] as {
      line: string;
      action: { label: string; onAction: () => Promise<void> };
    };
    expect(said.line).toBe("Added to Chapter, Sunday, December 13");
    expect(said.action.label).toBe("Undo");
    await said.action.onAction();
    expect(undo).toHaveBeenCalled();
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line: "Put back in suggested tasks",
      }),
    );
  });

  it("offers Report this only to a member who may use AI, and opens the report", async () => {
    state.card = card();
    state.minutes = posted();
    const { unmount } = render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bring two folding tables" }),
    );
    expect(screen.queryByRole("menuitem", { name: "Report this" })).toBeNull();
    unmount();
    state.permissions = ["ai:use"];
    render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Bring two folding tables" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Report this" }),
    );
    expect(screen.getByText("Report this suggestion")).toBeTruthy();
  });

  it("shows a look-alike task as a card of its own, with Same task, and keeps Create task (#8159)", async () => {
    const shown = card({
      match: {
        kind: "task",
        task: {
          id: "t9",
          title: "Bring folding tables",
          status: "TODO",
          due: null,
          points_awarded: false,
          sent_back_at: null,
        },
      },
    });
    state.card = shown;
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    // The old side-by-side and its words are gone.
    expect(screen.queryByText("Looks like a task you already have")).toBeNull();
    expect(screen.queryByRole("button", { name: "Create anyway" })).toBeNull();
    expect(screen.getByText("Possible match")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /^Bring folding tables/ })
        .getAttribute("href"),
    ).toBe("/events?task=t9");
    expect(screen.getByRole("button", { name: "Create task" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Same task" }));
    await waitFor(() => expect(shown.sameAsMatch).toHaveBeenCalled());
  });

  it("switches between Task and Event, with the held segment plain (#8159)", async () => {
    const shown = card();
    state.card = shown;
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    const task = screen.getByRole("radio", { name: "Task" });
    expect(task.getAttribute("aria-checked")).toBe("true");
    expect(task.className).toContain("ui-segments-segment--held-plain");
    expect(task.className).not.toContain("accent");
    await userEvent.click(screen.getByRole("radio", { name: "Event" }));
    expect(shown.setKind).toHaveBeenCalledWith("event");
  });

  it("greys Event for an officer who can't make events", () => {
    state.card = card({ canEvent: false });
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    expect(
      (screen.getByRole("radio", { name: "Event" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("draws the Event side and opens New event filled in from Create event (#8159)", async () => {
    const shown = card({
      kind: "event",
      eventName: "Rush postering night",
      eventDay: "2026-12-12",
      eventDayGuessed: true,
      match: {
        kind: "event",
        event: {
          id: "e7",
          name: "Rush postering",
          start_time: "2026-12-12T23:00:00Z",
        },
      },
    });
    state.card = shown;
    state.minutes = posted();
    state.permissions = ["events:create", "members:view"];
    beside();
    expect(screen.getByText("Rush postering night")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Same event" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create task" })).toBeNull();
    // Time picks in place; Who's coming says the form's default.
    expect(screen.getByRole("button", { name: /^Time\?/ })).toBeTruthy();
    expect(screen.getByLabelText("Who's coming: Everyone")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Create event" }));
    // With a link to the minutes, whatever is open beside them.
    expect(shown.eventSeed).toHaveBeenCalledWith(
      `${window.location.origin}/meetings/m1`,
    );
    // New event opens beside the minutes, on the card's seed.
    expect(
      await screen.findByText("New event on suggestion-event:s1"),
    ).toBeTruthy();
    // Making the event there names it on the suggestion, and the form closes.
    await userEvent.click(screen.getByRole("button", { name: "Make it" }));
    expect(shown.madeEvent).toHaveBeenCalledWith("e9", "Rush postering night");
    await waitFor(() =>
      expect(screen.queryByText("New event on suggestion-event:s1")).toBeNull(),
    );
    expect(at()).toBe("/events?event=e1");
  });
});

describe("posted minutes with no event, on their own page (#7809)", () => {
  const noEvent = (over: Partial<PostedMinutes> = {}) => {
    const answer = posted(over);
    return {
      ...answer,
      meeting: {
        ...answer.meeting,
        event_id: null,
        event_name: "Retreat planning",
        event_start_time: new Date(2026, 10, 29, 18, 48).toISOString(),
      },
    };
  };

  beforeEach(() => {
    setAddress("/meetings/m1");
    state.meeting = { event_id: null, status: "posted" };
    state.meetingMinutes = { status: "loading" };
  });

  it("opens at /events?meeting= as an event's page reads, with its name and day on its ticket", () => {
    state.meetingMinutes = noEvent();
    render(<MeetingRecord />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Retreat planning" }),
    ).toBeTruthy();
    expect(screen.getByText(/Sunday, November 29/)).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("Submit your spring housing form")).toBeTruthy();
    expect(row(/^Written by Elias Brandt\./)).toBeTruthy();
    // Nobody was marked, and it isn't this reader's to link.
    expect(screen.queryByRole("button", { name: "People" })).toBeNull();
    expect(screen.queryByText("Link button")).toBeNull();
  });

  it("offers Link a meeting on its ticket to whoever may edit them", () => {
    state.meetingMinutes = noEvent({ canEdit: true });
    render(<MeetingRecord />);
    expect(screen.getByText("Link button")).toBeTruthy();
  });

  it("draws the suggested-task card, as an event's page does", () => {
    state.card = card();
    state.meetingMinutes = noEvent();
    render(<MeetingRecord />);
    expect(
      screen.getByRole("region", { name: "Suggested tasks" }),
    ).toBeTruthy();
  });

  it("says minutes that are gone are gone, and goes back to Calendar", async () => {
    state.meetingMinutes = { status: "none" };
    inShell({
      at: "/events",
      draw: ({ address }) =>
        address.startsWith("/meetings/") ? (
          <MeetingRecord />
        ) : (
          <Link href="/meetings/m1">A link to them</Link>
        ),
    });
    await userEvent.click(screen.getByText("A link to them"));
    expect(screen.getByText("These minutes aren't here.")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: /Back to Calendar/ }),
    );
    expect(at()).toBe("/events");
  });

  it("says nothing of their people isn't here before they are read", async () => {
    setAddress("/meetings/m1?part=people");
    state.meeting = undefined;
    state.meetingPart = { status: "loading" };
    const { rerender } = render(<MeetingRecord />);
    expect(screen.queryByText(MINUTES_PAGE_COPY.partGone)).toBeNull();
    const retry = vi.fn();
    state.meetingPart = {
      status: "error",
      error: { status: 500 },
      retrying: false,
      retry,
    };
    rerender(<MeetingRecord key="failed" />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("opens a Notes row's part on its own page by the minutes' id", async () => {
    state.meetingMinutes = noEvent();
    setAddress("/meetings/m1/transcript");
    // The event's read says nothing here: only the minutes' own is drawn.
    state.part = { status: "gone" };
    state.meetingPart = transcript("Speaker 1: Welcome.");
    render(<MeetingRecord />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("searchbox")).toBeTruthy();
  });
});

describe("where a press in the minutes opens", () => {
  const head = (name: string) =>
    screen.getByRole("heading", { level: 1, name });
  const spots = (...things: Element[]) => things.map(spotOf);
  /** A close is the browser's Back, which answers a moment later. */
  const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
  const TASKS_PART = "/events?event=e1&part=tasks";

  beforeEach(() => {
    state.minutes = posted({ canAdd: true, canEdit: true });
    state.meeting = { event_id: "e1", status: "posted" };
  });

  it("opens a part inside the minutes, at the size they are, and goes back to them", async () => {
    state.part = tasksPart();
    beside();
    await userEvent.click(row(/^Tasks/));
    expect(spots(head("Tasks"), screen.getByText("/events"))).toEqual([
      "side",
      "middle",
    ]);
    // Every way out of it is the meeting's.
    await userEvent.click(screen.getByRole("button", { name: "Expand Tasks" }));
    expect(spotOf(head("Tasks"))).toBe("middle");
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Chapter" }),
    );
    await settle();
    expect(spotOf(head("Chapter"))).toBe("middle");
  });

  it("gives the transcript the middle, with the minutes at its side", async () => {
    state.part = transcript("Speaker 1: Hello.");
    beside();
    await userEvent.click(row(/^Transcript/));
    expect(spots(head("Transcript"), head("Chapter"))).toEqual([
      "middle",
      "side",
    ]);
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Chapter" }),
    );
    await settle();
    expect(at()).toBe("/events?event=e1");
    expect(spots(head("Chapter"), screen.getByText("/events"))).toEqual([
      "side",
      "middle",
    ]);
  });

  it("opens the reader's own task beside them", async () => {
    beside();
    await userEvent.click(
      screen.getByRole("link", { name: /^Bring two folding tables/ }),
    );
    expect(spots(screen.getByText("/events?task=t1"), head("Chapter"))).toEqual(
      ["side", "middle"],
    );
  });

  it("opens an event that is coming up in their pane, and Back returns to them", async () => {
    beside();
    await userEvent.click(
      screen.getByRole("link", { name: /^Power Point Night/ }),
    );
    expect(
      spots(screen.getByText("/events?event=e2"), screen.getByText("/events")),
    ).toEqual(["side", "middle"]);
    await goBack();
    expect(spotOf(head("Chapter"))).toBe("side");
  });

  it.each([
    [
      "Add on a date with no event",
      () =>
        userEvent.click(
          row(MINUTES_PAGE_COPY.addLabel("Composite photo retake")),
        ),
      "/events?new=1&day=2026-12-09",
    ],
    [
      "Edit minutes",
      async () => {
        await userEvent.click(row("More for Chapter"));
        await userEvent.click(
          screen.getByRole("menuitem", { name: /Edit minutes/ }),
        );
      },
      "/events?minutes=m1",
    ],
  ])("%s takes the middle, with them at its side", async (_, press, opens) => {
    beside();
    await press();
    expect(spots(screen.getByText(opens), head("Chapter"))).toEqual([
      "middle",
      "side",
    ]);
  });

  it.each([
    ["a task", "Book the DJ, Ada", "/events?task=t8"],
    ["an event", /^Rush postering/, "/events?event=e7"],
  ])(
    "opens %s made from the meeting beside its Tasks",
    async (_, name, opens) => {
      state.part = tasksPart({
        ...TASKS,
        done: [
          ...TASKS.done,
          {
            ...task(10, "Rush postering", null, "Saturday"),
            event: { id: "e7" },
          },
        ] as ReadyTasks["done"],
      });
      beside(TASKS_PART);
      await userEvent.click(screen.getByRole("link", { name }));
      expect(spots(screen.getByText(opens), head("Tasks"))).toEqual([
        "side",
        "middle",
      ]);
    },
  );

  it("opens Make a task over the meeting's Tasks with no room beside them", async () => {
    state.part = makeable();
    beside(TASKS_PART, "narrow");
    await userEvent.click(row("Make a task of Think about spring"));
    expect(screen.getByRole("heading", { name: "Make a task" })).toBeTruthy();
    expect(spotOf(head("Tasks"))).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Tasks" }),
    );
    await settle();
    expect(spotOf(head("Tasks"))).toBe("middle");
  });

  const makeATask = async () => {
    state.part = makeable();
    beside(TASKS_PART);
    await userEvent.click(row("Make a task of Think about spring"));
  };
  const changeFirst = async () => {
    state.card = card();
    state.permissions = ["tasks:manage", "members:view"];
    beside();
    await userEvent.click(row("More for Bring two folding tables"));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Change before creating" }),
    );
  };
  const createEvent = async () => {
    state.card = card({ kind: "event", eventName: "Rush postering night" });
    state.permissions = ["events:create", "members:view"];
    beside();
    await userEvent.click(row("Create event"));
  };
  const taskForm = () => screen.queryByRole("textbox", { name: "Task name" });
  const eventForm = () =>
    screen.queryByText("New event on suggestion-event:s1");

  describe.each([
    [
      "Make a task",
      makeATask,
      taskForm,
      "/events?new=task&minutes=m1&item=9",
      { on: TASKS_PART, head: "Tasks" },
    ],
    [
      "Change before creating",
      changeFirst,
      taskForm,
      "/events?new=task&minutes=m1&suggestion=s1",
      { on: "/events?event=e1", head: "Chapter" },
    ],
    [
      "Create event",
      createEvent,
      eventForm,
      "/events?new=1&minutes=m1&suggestion=s1",
      { on: "/events?event=e1", head: "Chapter" },
    ],
  ])("%s", (_, press, form, address, minutes) => {
    it("opens its form beside them, at an address of its own", async () => {
      await press();
      expect(at()).toBe(address);
      expect(spots(form()!, head(minutes.head))).toEqual(["side", "middle"]);
    });

    it.each([
      ["Back", goBack],
      [
        "Escape",
        async () => {
          // In a field, the key is the field's.
          act(() => (document.activeElement as HTMLElement).blur());
          await userEvent.keyboard("{Escape}");
          await settle();
        },
      ],
    ])("closes only the form on %s", async (_way, leave) => {
      await press();
      await leave();
      expect(form()).toBeNull();
      expect(at()).toBe(minutes.on);
      expect(spots(head(minutes.head), screen.getByText("/events"))).toEqual([
        "side",
        "middle",
      ]);
    });

    it("opens again from its address", async () => {
      await press();
      cleanup();
      beside(address);
      expect(form()).toBeTruthy();
    });
  });

  it("keeps what was typed in a suggestion's form for when it is opened again", async () => {
    await changeFirst();
    await userEvent.type(taskForm()!, " and chairs");
    await goBack();
    await userEvent.click(row("More for Bring two folding tables"));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Change before creating" }),
    );
    expect(taskForm()).toHaveProperty(
      "value",
      "Bring two folding tables and chairs",
    );
    // The X asks before it is let go.
    await userEvent.click(row("Close New task"));
    expect(screen.getByText(UNSAVED_CHANGES_WORDS.title)).toBeTruthy();
  });

  it("leaves a suggestion someone decided, and says so", async () => {
    state.permissions = ["tasks:manage", "members:view"];
    beside("/events?new=task&minutes=m1&suggestion=s1");
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "That suggestion was already decided.",
        }),
      ),
    );
    expect(at()).toBe("/meetings/m1");
  });

  it.each(["new=task", "new=1"])(
    "leaves the form of %s once the member decides its suggestion",
    async (form) => {
      state.permissions = ["tasks:manage", "events:create", "members:view"];
      state.card = card({});
      beside(`/events?${form}&minutes=m1&suggestion=s1`);
      act(() => state.decide!("here"));
      await waitFor(() => expect(at()).toBe("/meetings/m1"));
      expect(state.toast).not.toHaveBeenCalledWith(
        expect.objectContaining({
          line: "That suggestion was already decided.",
        }),
      );
    },
  );

  it.each([
    ["new=task", taskForm],
    ["new=1", eventForm],
  ])(
    "says someone else decided the suggestion of %s, and keeps its form",
    async (of, form) => {
      state.permissions = ["tasks:manage", "events:create", "members:view"];
      state.card = card({
        eventSeed: () => ({ key: "suggestion-event:s1", draft: {} as never }),
      });
      const address = `/events?${of}&minutes=m1&suggestion=s1`;
      beside(address);
      const open = form();
      expect(open).toBeTruthy();
      act(() => state.decide!("elsewhere"));
      expect(state.toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          line: "That suggestion was already decided.",
        }),
      );
      expect(at()).toBe(address);
      expect(form()).toBe(open);
    },
  );

  it("opens a look-alike, or the one a suggestion became, beside them", async () => {
    state.card = card({
      match: {
        kind: "task",
        task: {
          id: "t9",
          title: "Bring folding tables",
          status: "TODO",
          due: null,
          points_awarded: false,
          sent_back_at: null,
        },
      },
      sameAsMatch: vi.fn(async () => ({
        ok: true as const,
        line: "Noted",
        open: { kind: "task" as const, id: "t10" },
      })),
    });
    beside();
    await userEvent.click(
      screen.getByRole("link", { name: /^Bring folding tables/ }),
    );
    expect(spots(screen.getByText("/events?task=t9"), head("Chapter"))).toEqual(
      ["side", "middle"],
    );
    await userEvent.click(row("Same task"));
    await waitFor(() => expect(state.toast).toHaveBeenCalled());
    act(() => state.toast.mock.lastCall![0].action.onAction());
    expect(
      spots(screen.getByText("/events?task=t10"), head("Chapter")),
    ).toEqual(["side", "middle"]);
  });

  /** A suggestion that is an event, and the one the chapter has like it. */
  const alikeEvent = () =>
    card({
      kind: "event",
      eventName: "Rush postering night",
      match: {
        kind: "event",
        event: {
          id: "e8",
          name: "Rush postering",
          start_time: "2026-12-12T23:00:00Z",
        },
      } as SuggestedTaskCard["match"],
      sameAsMatch: vi.fn(async () => ({
        ok: true as const,
        line: "Noted",
        open: { kind: "event" as const, id: "e8" },
      })),
      madeEvent: vi.fn(async () => ({
        ok: true as const,
        line: "Created",
        open: { kind: "event" as const, id: "e9" },
      })),
    });
  const openFromToast = async () => {
    await waitFor(() => expect(state.toast).toHaveBeenCalled());
    act(() => state.toast.mock.lastCall![0].action.onAction());
  };

  it.each([
    [
      "the one it is like",
      () =>
        userEvent.click(screen.getByRole("link", { name: /^Rush postering/ })),
      "/events?event=e8",
    ],
    [
      "the one it turned out to be",
      async () => {
        await userEvent.click(row("Same event"));
        await openFromToast();
      },
      "/events?event=e8",
    ],
  ])(
    "opens %s, an event, beside the event whose minutes they are",
    async (_, press, opens) => {
      state.permissions = ["events:create", "members:view"];
      state.card = alikeEvent();
      beside();
      await press();
      expect(spots(screen.getByText(opens), head("Chapter"))).toEqual([
        "side",
        "middle",
      ]);
    },
  );

  it("opens the event made from one at their side, and goes back to them", async () => {
    state.permissions = ["events:create", "members:view"];
    state.card = alikeEvent();
    beside();
    await userEvent.click(row("Create event"));
    await userEvent.click(row("Make it"));
    await settle();
    await openFromToast();
    expect(spotOf(screen.getByText("/events?event=e9"))).toBe("side");
    await goBack();
    await waitFor(() => expect(spotOf(head("Chapter"))).toBe("side"));
  });
});
