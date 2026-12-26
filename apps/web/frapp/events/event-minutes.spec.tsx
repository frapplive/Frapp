import { handedEventFormName } from "@repo/chat-core/event-form";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  DraftMinutes,
  EventMinutes,
  MinutesPartPage as MinutesPartData,
  PostedMinutes,
} from "@repo/hooks/event-minutes";
import type { SuggestedTaskCard } from "@repo/hooks/suggested-task-card";
import type { EventPage as EventPageData } from "@repo/hooks/event-page";
import {
  EMPTY_MEETING_CONTENT,
  minutesDraftTasksOf,
  transcriptTurns,
  type MeetingActionItem,
} from "@repo/validation";
import { EventPage } from "./event-page";
import { EventsPlace } from "./events-place";

/**
 * A posted meeting's tabs on its event page (3B2, #7280) and a part of its
 * minutes on its own page (3B4, #7287). What each says is `useEventMinutes`
 * and `useMinutesPart`, whose rules `minutes-parts.spec.ts` in
 * `@repo/validation` holds; this proves the page draws them and moves
 * through them.
 */

const state = vi.hoisted(() => ({
  page: { status: "loading" } as unknown,
  minutes: { status: "none" } as unknown,
  notYet: { status: "hidden" } as unknown,
  meetingMinutes: { status: "loading" } as unknown,
  meetingPart: { status: "loading" } as unknown,
  partElsewhere: null as unknown,
  people: null as unknown,
  part: { status: "loading" } as unknown,
  params: new URLSearchParams(),
  replace: vi.fn(),
  push: vi.fn(),
  close: vi.fn(),
  routerPush: vi.fn(),
  routerReplace: vi.fn(),
  assign: vi.fn(),
  pushHref: vi.fn(),
  canCreateEvents: false,
  card: null as unknown,
  toast: vi.fn(),
  permissions: [] as string[],
  make: vi.fn(),
}));

// Opening today's pages (a task, the minutes editor) replaces the document;
// jsdom's real `location.assign` throws "not implemented".
Object.defineProperty(window, "location", {
  value: { ...window.location, assign: state.assign },
  writable: true,
});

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
vi.mock("./minutes-start", () => ({
  useMinutesStartButton: () => ({ shown: false, node: null }),
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/events",
  useRouter: () => ({ push: state.routerPush, replace: state.routerReplace }),
  useSearchParams: () => state.params,
}));
vi.mock("@/lib/address/address", () => ({
  replaceAddress: state.replace,
  pushAddress: state.push,
  closeAddress: state.close,
  pushAddressHref: state.pushHref,
}));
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
    elsewhere: state.partElsewhere,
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
  // A Not tasks row's Assign and Make a task (#6062).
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
// Who may make an event, for a Coming up date's Add to Calendar (#7008).
vi.mock("@repo/hooks/coming-up-tracking", () => ({
  useComingUpTracking: () => ({ canCreateEvents: state.canCreateEvents }),
}));
// The card's rules are `suggested-task-card.spec.ts`'s; this draws it.
vi.mock("@repo/hooks/suggested-task-card", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/suggested-task-card")>()),
  useSuggestedTaskCard: () => state.card,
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
vi.mock("../ui/toast", async (importOriginal) => ({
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
    seedIn,
    onCreated,
  }: {
    seed?: { key: string };
    seedIn?: string;
    onCreated?: (id: string | null, name: string) => void;
  }) => (
    <div>
      <p>
        New event on {seed?.key} as a {seedIn}
      </p>
      <button
        type="button"
        onClick={() => onCreated?.("e9", "Rush postering night")}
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
  event: { id: "e1", name: "Chapter" } as Ready["event"],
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
  countReading: false,
  startNow: null,
  excuses: null,
  myExcuse: { kind: "none" },
  peopleFailed: null,
  people: { kind: "invitees", rows: [], count: "0 people" },
};

const decision = (title: string, text: string | null = null) => ({
  title,
  vote: "Passed 31 to 5",
  text,
});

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

/** Posted minutes read by an officer who may give tasks (#6062). */
function makeable(item: Partial<MeetingActionItem> = {}): EventMinutes {
  const answer = posted();
  if (answer.status !== "posted" || answer.tasks.status !== "ready") {
    return answer;
  }
  const row = task(9, "Think about spring", null, "Unassigned · Suggested");
  return {
    ...answer,
    tasks: {
      ...answer.tasks,
      notTasks: [{ ...row, item: { ...row.item, ...item }, makeable: true }],
    },
  };
}

function posted(overrides: Partial<PostedMinutes> = {}): EventMinutes {
  const answer = postedAnswer(overrides);
  // The minutes' ⋯ reads the meeting's own `can_edit`, as the API sends it.
  return answer.status === "posted"
    ? { ...answer, meeting: { ...answer.meeting, can_edit: answer.canEdit } }
    : answer;
}

function postedAnswer(overrides: Partial<PostedMinutes> = {}): EventMinutes {
  return {
    status: "posted",
    meeting: {
      id: "m1",
      event_name: "Chapter",
      status: "posted",
    } as PostedMinutes["meeting"],
    tabs: ["summary", "notes", "tasks", "people"],
    postedLine: "Minutes posted by Elias Brandt at 10:05 PM",
    canEdit: false,
    summary: {
      yours: [
        {
          index: 0,
          title: "Submit your spring housing form",
          meta: "Due Thursday, December 3",
          status: "todo",
          taskId: null,
        },
        {
          index: 1,
          title: "Bring two folding tables",
          meta: "Overdue",
          status: "overdue",
          taskId: "t1",
        },
      ],
      inShort: {
        heading: "In short",
        lines: ["Formal moves to Saturday, February 20."],
      },
      comingUp: [
        {
          date: "2026-12-04",
          day: "Friday, December 4",
          text: "Power Point Night",
          eventId: "e2",
        },
        {
          date: "2026-12-09",
          day: "Wednesday, December 9",
          text: "Composite photo retake",
          eventId: null,
        },
      ],
    },
    notes: {
      decisions: [
        decision(
          "Three people on each kitchen crew",
          "Every member takes three or four nights a semester.",
        ),
        decision(
          "Formal moves to Saturday, February 20",
          "Moved for the venue.",
        ),
        decision(
          "$600 for twelve new study room chairs",
          "From the house fund.",
        ),
        decision("A second fridge", "For the third floor."),
        decision("A brotherhood retreat", "In March."),
      ],
      tabled: [
        {
          text: "Whether seniors keep their parking spots",
          from: "Tabled from Sunday, November 22",
        },
      ],
      parts: [
        { part: "announcements", label: "Announcements", count: "12" },
        { part: "discussion_log", label: "Discussion", count: "20 topics" },
        { part: "transcript", label: "Transcript", count: null },
      ],
    },
    tasks: {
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
    },
    ...overrides,
  } as EventMinutes;
}

beforeEach(() => {
  state.card = null;
  state.make.mockReset();
  state.permissions = [];
  state.toast.mockReset();
  state.page = page;
  state.minutes = { status: "none" };
  state.notYet = { status: "hidden" };
  state.people = { status: "ready", missed: [], came: [] };
  state.part = { status: "loading" };
  state.params = new URLSearchParams("event=e1");
  for (const fn of [
    state.replace,
    state.push,
    state.close,
    state.routerPush,
    state.routerReplace,
    state.assign,
    state.pushHref,
  ]) {
    fn.mockReset();
  }
});
afterEach(cleanup);

describe("a meeting's minutes on its event page", () => {
  it("draws no tabs when there are no posted minutes", () => {
    render(<EventPage eventId="e1" />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByText("43 of 50 came")).toBeTruthy();
  });

  it("says who posted them, then opens on Summary", () => {
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByText("Minutes posted by Elias Brandt at 10:05 PM"),
    ).toBeTruthy();
    // Who can read them, by the type: the lock chip, its line on hover (#7891).
    expect(
      screen.getByRole("button", {
        name: "Actives and New members. 44 can read: Actives, President, + New members",
      }),
    ).toBeTruthy();
    const tabs = screen.getByRole("tablist", { name: "Chapter" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Summary", "Notes", "Tasks", "People"]);
    expect(
      screen
        .getByRole("tab", { name: "Summary" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Yours from this meeting")).toBeTruthy();
    expect(screen.getByText("Submit your spring housing form")).toBeTruthy();
    expect(screen.getByText("Due Thursday, December 3")).toBeTruthy();
    expect(
      screen.getByText("Formal moves to Saturday, February 20."),
    ).toBeTruthy();
    // A date with its event opens it; one without doesn't.
    expect(
      screen
        .getByRole("link", { name: "Friday, December 4" })
        .getAttribute("href"),
    ).toContain("e2");
    expect(
      screen.getByText("Power Point Night · On the calendar"),
    ).toBeTruthy();
    // A Yours row opens the task it became; one with no task isn't a button.
    expect(
      screen.queryByRole("link", { name: "Submit your spring housing form" }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Wednesday, December 9" }),
    ).toBeNull();
  });

  it("opens the task a Yours row became on the task page", () => {
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    // On its page in Calendar (3A8), not today's Activity.
    expect(
      screen
        .getByRole("link", { name: "Bring two folding tables" })
        .getAttribute("href"),
    ).toBe("/events?task=t1");
  });

  it("offers Add to Calendar on a date with no event, to who may make one", async () => {
    state.minutes = posted();
    state.canCreateEvents = false;
    const { unmount } = render(<EventPage eventId="e1" />);
    expect(
      screen.queryByRole("button", { name: "Add to Calendar" }),
    ).toBeNull();
    unmount();
    state.canCreateEvents = true;
    render(<EventPage eventId="e1" />);
    // Only the date with no event: Power Point Night is already on it.
    const adds = screen.getAllByRole("button", { name: "Add to Calendar" });
    expect(adds).toHaveLength(1);
    await userEvent.click(adds[0]!);
    expect(state.routerPush).toHaveBeenCalledWith(
      "/events?new=1&day=2026-12-09",
    );
    expect(handedEventFormName("2026-12-09")).toBe("Composite photo retake");
    state.canCreateEvents = false;
  });

  it("keeps the tab in the address, the first tab out of it", async () => {
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("tab", { name: "Notes" }));
    expect(state.replace).toHaveBeenCalledWith({ tab: "notes" });
  });

  it("opens Notes from the address, decisions opening in place", async () => {
    state.minutes = posted();
    state.params = new URLSearchParams("event=e1&tab=notes");
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Decisions")).toBeTruthy();
    // The first is open; three show, then Show all.
    const first = screen.getByRole("button", {
      name: /Three people on each kitchen crew/,
    });
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getByText("Every member takes three or four nights a semester."),
    ).toBeTruthy();
    expect(screen.queryByText("A brotherhood retreat")).toBeNull();
    const second = screen.getByRole("button", { name: /Formal moves/ });
    expect(second.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(second);
    expect(screen.getByText("Moved for the venue.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Show all 5" }));
    expect(screen.getByText("A brotherhood retreat")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show fewer" })).toBeTruthy();

    expect(
      screen.getByText("Whether seniors keep their parking spots"),
    ).toBeTruthy();
    expect(screen.getByText("Tabled from Sunday, November 22")).toBeTruthy();
    expect(screen.getByText("20 topics")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Transcript" }));
    expect(state.push).toHaveBeenCalledWith({ part: "transcript" });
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
    expect(state.pushHref).toHaveBeenCalledWith("/events?minutes=m1");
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
    state.params = new URLSearchParams("event=e1&part=announcements");
    state.part = {
      status: "ready",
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
    render(<EventsPlace />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Announcements" }),
    ).toBeTruthy();
    expect(screen.getByText("Housing forms are due Thursday")).toBeTruthy();
    expect(screen.getByText("Treasurer:", { exact: false })).toBeTruthy();
  });

  it("ignores a part it doesn't know, and opens the event", () => {
    state.params = new URLSearchParams("event=e1&part=decisions");
    render(<EventsPlace />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Chapter" }),
    ).toBeTruthy();
  });

  it("reads Discussion by topic", () => {
    state.params = new URLSearchParams("event=e1&part=discussion_log");
    state.part = {
      status: "ready",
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
    render(<EventsPlace />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Kitchen crews" }),
    ).toBeTruthy();
    expect(screen.getByText("Three on a crew")).toBeTruthy();
  });

  it("finds in the transcript, marking the words, and says when nothing matches", async () => {
    state.params = new URLSearchParams("event=e1&part=transcript");
    state.part = transcript(
      "Elias Brandt: Next is kitchen crews.\nSpeaker 4: Does that mean more nights?",
    );
    render(<EventsPlace />);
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
    state.params = new URLSearchParams("event=e1&part=transcript");
    state.part = transcript("Speaker 1: Hello.");
    render(<EventsPlace />);
    await userEvent.click(
      screen.getByRole("button", { name: /Back to Chapter/ }),
    );
    expect(state.close).toHaveBeenCalledWith(["part"]);
  });

  it("says when the part isn't in these minutes", () => {
    state.params = new URLSearchParams("event=e1&part=old_business");
    state.part = { status: "gone" };
    render(<EventsPlace />);
    expect(
      screen.getByText("This part of the minutes isn't here."),
    ).toBeTruthy();
  });
});

describe("a posted meeting's Tasks and People (3B3)", () => {
  it("lists open, done and not-yet-task items, three at a time", async () => {
    state.minutes = posted();
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("5 · 1 overdue")).toBeTruthy();
    expect(screen.getByText("Send the budget")).toBeTruthy();
    expect(screen.queryByText("Print programs")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 5" }));
    expect(screen.getByText("Print programs")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Book the DJ" }).getAttribute("href"),
    ).toBe("/events?task=t8");
    // A row the marks give no task id doesn't open.
    expect(screen.queryByRole("link", { name: "Send the budget" })).toBeNull();
    expect(screen.getByText("Unassigned · Suggested")).toBeTruthy();
  });

  it("filters to Mine from the Filter button, never a switcher over the list", async () => {
    state.minutes = posted();
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    await userEvent.click(screen.getByRole("radio", { name: /Mine/ }));
    expect(screen.getByText("Only yours")).toBeTruthy();
    expect(screen.getByText("Send the budget")).toBeTruthy();
    expect(screen.queryByText("Book the hall")).toBeNull();
    expect(screen.queryByText("Think about spring")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(screen.queryByText("Only yours")).toBeNull();
    expect(screen.getByText("Book the hall")).toBeTruthy();
  });

  it("reads Not tasks rows only, for a member who can't give tasks (#6062)", () => {
    state.minutes = posted();
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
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
    state.minutes = makeable();
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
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

  it("assigns a Not tasks row to the people ticked once the finder closes (#6062)", async () => {
    state.minutes = makeable();
    state.params = new URLSearchParams("event=e1&tab=tasks");
    state.make.mockResolvedValue({
      index: 9,
      task: { id: "t9", who: { assignee_ids: ["tess"] } },
    });
    render(<EventPage eventId="e1" />);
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
    state.minutes = makeable();
    state.params = new URLSearchParams("event=e1&tab=tasks");
    state.make.mockResolvedValue({
      index: 9,
      task: { id: "t9", who: { assignee_ids: ["sam"] } },
    });
    render(<EventPage eventId="e1" />);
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
    state.minutes = makeable({ owner_user_id: "sam", due_date: "2020-12-18" });
    state.params = new URLSearchParams("event=e1&tab=tasks");
    state.make.mockResolvedValue({
      index: 9,
      task: { id: "t9", who: { assignee_ids: ["sam"] } },
    });
    render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "Make a task of Think about spring" }),
    );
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
          assignee_ids: ["sam"],
          title: "Think about spring",
          due_date: "2020-12-18",
        },
      }),
    );
    // Back on the meeting.
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Make a task" })).toBeNull(),
    );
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
    state.params = new URLSearchParams("event=e1&tab=people");
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Didn't come")).toBeTruthy();
    expect(screen.getByText("Came")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Late" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Excused" })).toBeTruthy();
    expect(screen.queryByText("Who's coming")).toBeNull();
    expect(screen.queryByText("Marking attendance")).toBeNull();
  });

  it("says nothing about tasks until their marks are read", () => {
    state.minutes = posted({ tasks: { status: "loading" } });
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    expect(screen.getByLabelText("Loading the tasks")).toBeTruthy();
    expect(screen.queryByText(/· Suggested/)).toBeNull();
  });

  it("says the tasks couldn't load, with a retry", async () => {
    const retry = vi.fn();
    state.minutes = posted({
      tasks: { status: "error", error: undefined, retrying: false, retry },
    });
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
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
    state.params = new URLSearchParams("event=e1&tab=people");
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Member 7")).toBeTruthy();
    expect(screen.queryByText("Member 8")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 10" }));
    expect(screen.getByText("Member 9")).toBeTruthy();
  });

  it("gives the taker People to mark attendance in, with no Edit attendance row (Paul, 2026-12-14)", async () => {
    state.minutes = posted();
    state.page = {
      ...page,
      phase: "past",
      attendanceAction: "Edit attendance",
      count: { words: "2 of 4 came", share: null },
    };
    // `useMinutesPeople` reads nothing for the taker.
    state.people = null;
    state.params = new URLSearchParams("event=e1&tab=people");
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Marking attendance")).toBeTruthy();
    expect(screen.queryByText("Didn't come")).toBeNull();
    expect(screen.getAllByText("2 of 4 came")).toHaveLength(1);
    const more = screen.queryByRole("button", { name: /^More/ });
    if (more) {
      await userEvent.click(more);
      expect(
        screen.queryByRole("menuitem", { name: /Edit attendance/ }),
      ).toBeNull();
    }
  });

  it("keeps the event's own people in People where the chapter shows readers no attendance", () => {
    state.minutes = posted();
    state.people = null;
    state.params = new URLSearchParams("event=e1&tab=people");
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByRole("tab", { name: "People" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Who's coming")).toBeTruthy();
  });
});

const NAMES: Record<string, string> = {
  tess: "Tess Vaughn",
  sam: "Sam Whitlock",
};

/** The reader's own draft under the tabs (3B7), with an editor to change it. */
function draftMinutes(
  items: MeetingActionItem[],
  editor: Partial<DraftMinutes["editor"]> = {},
): EventMinutes {
  const content = { ...EMPTY_MEETING_CONTENT, action_items: items };
  const base = posted() as Extract<EventMinutes, { status: "posted" }>;
  return {
    status: "draft",
    meeting: {
      id: "m1",
      event_name: "Chapter",
      status: "draft",
    } as DraftMinutes["meeting"],
    tabs: ["summary", "notes", "tasks", "people"],
    savedLine: "Saved at 9:41 PM",
    summary: { ...base.summary, yours: [] },
    notes: base.notes,
    tasks: minutesDraftTasksOf(items, (id) => NAMES[id] ?? id, null),
    editor: {
      draft: { meeting_type: "chapter", other_label: "", content },
      dirty: false,
      stale: false,
      saving: false,
      posting: false,
      savedAt: null,
      failure: null,
      edit: vi.fn(),
      post: vi.fn(async () => true),
      loadTheirs: vi.fn(async () => true),
      save: vi.fn(async () => null),
      ...editor,
    } as unknown as DraftMinutes["editor"],
  } as EventMinutes;
}

const item = (patch: Partial<MeetingActionItem>): MeetingActionItem => ({
  text: "Book the hall",
  owner_user_id: null,
  due_date: null,
  ...patch,
});

describe("the reader's own draft under the tabs (3B7)", () => {
  const items = [
    item({
      text: "Send the housing form",
      owner_user_id: "tess",
      due_date: "2026-11-30",
    }),
    item({ text: "Submit your housing form", audience: "invited" }),
    item({ text: "Ask the university about a washer" }),
  ];

  it("opens in four tabs, flagged Not posted with its save line, Edit and Post minutes", async () => {
    state.minutes = draftMinutes(items);
    state.page = { ...page, canEdit: true };
    state.permissions = ["*"];
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Not posted")).toBeTruthy();
    expect(screen.getByText("Saved at 9:41 PM")).toBeTruthy();
    expect(screen.getByText("43 of 50 came")).toBeTruthy();
    expect(
      within(screen.getByRole("tablist", { name: "Chapter" }))
        .getAllByRole("tab")
        .map((tab) => tab.getAttribute("aria-label") ?? tab.textContent),
    ).toEqual(["Summary", "Notes", "Tasks, 1", "People"]);
    expect(screen.getByRole("button", { name: "Post minutes" })).toBeTruthy();
    // Edit is the minutes'; the event's own moves to the ⋯.
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await waitFor(() =>
      expect(state.pushHref).toHaveBeenCalledWith(
        expect.stringContaining("minutes=m1"),
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Edit event" }));
    expect(state.routerPush).toHaveBeenCalledWith(
      "/events?event=e1&edit=1&full=1",
    );
    state.page = page;
  });

  it("lists Assigned, then Suggested tasks with their count in the warning colour, with their chips", () => {
    state.minutes = draftMinutes(items);
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Assigned")).toBeTruthy();
    const suggested = screen.getByText("Suggested tasks");
    expect(suggested.nextElementSibling?.textContent).toBe("1");
    expect(suggested.nextElementSibling?.className).toContain("fr:text-warn");
    // The tab says it too, until each has someone (Paul, 2026-12-14).
    expect(screen.getByRole("tab", { name: "Tasks, 1" })).toBeTruthy();
    expect(
      // Named as the roster names them (this spec's roster names each by id).
      screen.getByRole("button", {
        name: "Who Send the housing form is for, tess",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Who Submit your housing form is for, Everyone invited",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Who Ask the university about a washer is for, Add someone",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "When Ask the university about a washer is due, Add a date",
      }),
    ).toBeTruthy();
  });

  it("saves a name, several names and a removal through the draft's own edit", async () => {
    const edit = vi.fn();
    state.minutes = draftMinutes(items, { edit });
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Who Ask the university about a washer is for, Add someone",
      }),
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
    await userEvent.click(
      screen.getByRole("button", { name: "More for Send the housing form" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [items[1], items[2]],
    });
  });

  it("posts with the named items made tasks, then lands on Tasks", async () => {
    const post = vi.fn(async () => true);
    state.minutes = draftMinutes(items, { post });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: "Post minutes" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    // The tabs show To tell, so their Post sends those messages (#7531).
    expect(post).toHaveBeenCalledWith({ sendMessages: true });
    expect(state.toast).toHaveBeenCalledWith({ line: "Minutes posted" });
    expect(state.replace).toHaveBeenCalledWith({ tab: "tasks" });
  });

  it("stays put when the post didn't land", async () => {
    state.minutes = draftMinutes(items, { post: vi.fn(async () => false) });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: "Post minutes" }));
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("says someone else saved, and offers their version", async () => {
    const loadTheirs = vi.fn(async () => true);
    state.minutes = draftMinutes(items, { stale: true, loadTheirs });
    render(<EventPage eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", { name: /Load their version/ }),
    );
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

  it("lists the messages first, before Assigned, each with who it goes to", () => {
    state.minutes = draftMinutes(items);
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    const headings = screen
      .getAllByText(/^(To tell|Assigned)$/)
      .map((node) => node.textContent);
    expect(headings).toEqual(["To tell", "Assigned"]);
    expect(screen.getByText("To tell").nextElementSibling?.textContent).toBe(
      "2",
    );
    expect(
      screen.getByRole("button", {
        name: 'Who gets "The retreat moved to Saturday.", Pick who to tell',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: 'Who gets "Dues are due Friday.", #general',
      }),
    ).toBeTruthy();
    // A message is not a task: it has no who or date chips.
    expect(screen.queryByRole("button", { name: /^Who Tell Sam/ })).toBeNull();
  });

  it("sends it to a member or a channel picked from Forward's picker", async () => {
    const edit = vi.fn();
    state.minutes = draftMinutes(items, { edit });
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    const open = () =>
      userEvent.click(
        screen.getByRole("button", {
          name: 'Who gets "The retreat moved to Saturday.", Pick who to tell',
        }),
      );
    await open();
    const picker = screen.getByRole("dialog", { name: "Who to tell" });
    await userEvent.click(
      within(picker).getByRole("option", { name: "Sam Whitlock" }),
    );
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
    // The pick stays on the row, so the focus goes back to its chip.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", {
          name: 'Who gets "The retreat moved to Saturday.", Pick who to tell',
        }),
      ),
    );
    await open();
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Who to tell" })).getByRole(
        "option",
        { name: "general" },
      ),
    );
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

  it("edits the message in place, makes it a task, or removes it from the ⋯", async () => {
    const edit = vi.fn();
    state.minutes = draftMinutes(items, { edit });
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    const more = () =>
      userEvent.click(
        screen.getByRole("button", {
          name: "More for The retreat moved to Saturday.",
        }),
      );
    await more();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Edit message" }),
    );
    const field = screen.getByRole("textbox", { name: "Message" });
    await userEvent.clear(field);
    await userEvent.type(field, "Retreat is Saturday now.");
    // Enter that ends an IME composition picks the word, never Save.
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(edit).not.toHaveBeenCalled();
    await userEvent.type(field, "{Enter}");
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [
        items[0],
        {
          ...items[1],
          tell: { ...items[1]!.tell, message: "Retreat is Saturday now." },
        },
        items[2],
      ],
    });
    await more();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Make it a task" }),
    );
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [items[0], { ...items[1], tell: null }, items[2]],
    });
    await more();
    await userEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    expect(edit).toHaveBeenLastCalledWith({
      action_items: [items[0], items[2]],
    });
  });

  it("closes message edit on Escape when untouched and asks before discarding edited words", async () => {
    state.minutes = draftMinutes(items, { edit: vi.fn() });
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    const openEdit = async () => {
      await userEvent.click(
        screen.getByRole("button", {
          name: "More for The retreat moved to Saturday.",
        }),
      );
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Edit message" }),
      );
      return screen.getByRole("textbox", { name: "Message" });
    };

    await openEdit();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();

    const field = await openEdit();
    await userEvent.type(field, " at noon");
    await userEvent.keyboard("{Escape}");
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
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
    ).toContain("border-dashed");
  });

  it("dismisses from the ⋯, and opens the task form to change it first", async () => {
    const shown = card();
    state.card = shown;
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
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
    expect(
      screen.getByRole("heading", { name: "Change before creating" }),
    ).toBeTruthy();
    expect(
      (screen.getByRole("textbox", { name: "Task name" }) as HTMLInputElement)
        .value,
    ).toBe("Bring two folding tables");
  });

  it("keeps Everyone invited when Change before creating opens the form (#7533)", async () => {
    state.card = card({
      who: { kind: "invited" },
      whoLabel: "Everyone invited",
    });
    state.minutes = posted();
    render(<EventPage eventId="e1" />);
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

  it("shows a look-alike task as one quiet row, with Same task, and keeps Create task (#8159)", async () => {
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
    expect(
      screen.getByRole("button", { name: "Bring folding tables" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Possible match")).toBeTruthy();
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
    expect(task.className).toContain("fr:bg-fill-thumb");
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
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Rush postering night")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Same event" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create task" })).toBeNull();
    // Time picks in place; Who's coming says the form's default.
    expect(screen.getByRole("button", { name: /^Time\?/ })).toBeTruthy();
    expect(screen.getByLabelText("Who's coming: Everyone")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Create event" }));
    expect(shown.eventSeed).toHaveBeenCalled();
    // The page draws New event in the minutes' place, on the card's seed.
    expect(
      await screen.findByText("New event on suggestion-event:s1 as a pane"),
    ).toBeTruthy();
    // Making the event there names it on the suggestion, and the page comes back.
    await userEvent.click(screen.getByRole("button", { name: "Make it" }));
    expect(shown.madeEvent).toHaveBeenCalledWith("e9", "Rush postering night");
    expect(
      await screen.findByRole("region", { name: "Suggested tasks" }),
    ).toBeTruthy();
  });
});

describe("posted minutes with no event, on their own page (#7809)", () => {
  const noEvent = () => {
    const answer = posted();
    if (answer.status !== "posted") throw new Error("posted");
    return {
      ...answer,
      status: "posted" as const,
      title: "Retreat planning · Sunday, November 29",
      meeting: {
        ...answer.meeting,
        event_id: null,
        event_name: "Retreat planning",
        event_start_time: "2026-11-29T19:00:00Z",
      },
    };
  };

  beforeEach(() => {
    state.params = new URLSearchParams("meeting=m1");
    state.meetingMinutes = { status: "loading" };
  });

  it("opens at /events?meeting=, with its title, who posted them and the tabs, no People", () => {
    state.meetingMinutes = noEvent();
    render(<EventsPlace />);
    expect(
      screen.getAllByText("Retreat planning · Sunday, November 29").length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText("Minutes posted by Elias Brandt at 10:05 PM"),
    ).toBeTruthy();
    expect(
      within(
        screen.getByRole("tablist", { name: "Minutes of Retreat planning" }),
      )
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Summary", "Notes", "Tasks"]);
    expect(screen.getByText("Submit your spring housing form")).toBeTruthy();
  });

  it("draws the suggested-task card, as an event's page does", () => {
    state.card = card();
    state.meetingMinutes = noEvent();
    render(<EventsPlace />);
    expect(
      screen.getByRole("region", { name: "Suggested tasks" }),
    ).toBeTruthy();
  });

  it("sends minutes with an event, or a draft, on to where they open", async () => {
    state.meetingMinutes = {
      status: "elsewhere",
      meeting: { id: "m1", event_id: "e1", status: "posted" },
    };
    render(<EventsPlace />);
    await waitFor(() =>
      expect(state.routerReplace).toHaveBeenCalledWith("/events?event=e1"),
    );
    cleanup();
    state.meetingMinutes = {
      status: "elsewhere",
      meeting: { id: "m1", event_id: null, status: "draft" },
    };
    render(<EventsPlace />);
    await waitFor(() =>
      expect(state.routerReplace).toHaveBeenCalledWith("/events?minutes=m1"),
    );
  });

  it("says minutes that are gone are gone, and goes back to Calendar", async () => {
    state.meetingMinutes = { status: "none" };
    render(<EventsPlace />);
    expect(screen.getByText("These minutes aren't here.")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: /Back to Calendar/ }),
    );
    expect(state.routerPush).toHaveBeenCalledWith("/events");
  });

  it("opens a Notes row's part on its own page by the minutes' id", async () => {
    state.meetingMinutes = noEvent();
    state.params = new URLSearchParams("meeting=m1&part=transcript");
    // The event's read says nothing here: only the minutes' own is drawn.
    state.part = { status: "gone" };
    state.meetingPart = transcript("Speaker 1: Welcome.");
    state.partElsewhere = null;
    render(<EventsPlace />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("searchbox")).toBeTruthy();
  });

  it("takes a part of minutes that have an event now on to their event's page", async () => {
    state.params = new URLSearchParams("meeting=m1&part=transcript");
    state.meetingPart = { status: "loading" };
    state.partElsewhere = { id: "m1", event_id: "e1", status: "posted" };
    render(<EventsPlace />);
    await waitFor(() =>
      expect(state.routerReplace).toHaveBeenCalledWith(
        "/events?event=e1&part=transcript",
      ),
    );
    state.partElsewhere = null;
  });
});
