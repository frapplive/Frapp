import {
  ASK_COPY,
  MINUTES_PAGE_COPY,
  MINUTES_PAGE_EDITOR_COPY,
} from "@repo/validation";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAddress } from "@/tests/address-search-params";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { receiveStagedCard } from "@repo/chat-core/staged-card";
import {
  EVENT_PAGE_WORDS,
  type EventPage as EventPageData,
} from "@repo/hooks/event-page";
import { EventPage } from "./event-page";

/**
 * The event page in the new look (3A6, #7005): the head, the live card, the
 * organizer's excuses and People switch, the member's Ask to be excused and
 * the excuse it leaves, and a gone event. What it says comes from
 * `useEventPage`, whose lines `event-page.spec.ts` in `@repo/hooks` holds.
 */

const state = vi.hoisted(() => ({
  page: { status: "loading" } as unknown,
  decide: vi.fn(),
  send: vi.fn(),
  edit: vi.fn(),
  withdraw: vi.fn(),
  push: vi.fn(),
  minutes: { status: "none" } as unknown,
  /** Who can read the posted minutes, or that it is still being read. */
  agenda: { visible: false } as unknown,
  /** The meetings a phone is recording now. */
  liveRecordings: [] as { event_id: string; user_id: string }[],
  liveRecordingsAsked: null as null | { enabled?: boolean },
  startNow: vi.fn(),
  startNowPending: false,
  /** The head's in-place saves (`useEventHeadEdit`, its own spec in hooks). */
  headSave: vi.fn(),
  headProblem: null as null | { field: string; text: string },
  headFailure: null as string | null,
  headReady: true,
  minutesStart: {
    shown: false,
    reading: false,
    draftId: null,
    node: null,
  } as {
    shown: boolean;
    reading: boolean;
    draftId: string | null;
    node: unknown;
  },
  /** What Start minutes was handed (`minutes-start.tsx`, its own spec). */
  minutesStartOptions: {} as { onRecord?: unknown },
  /** What the page handed the minutes' slot (`event-minutes.tsx`). */
  minutesSlot: {} as { recordingComing?: boolean },
  /** What the recorder hands the page (`event-recorder.tsx`, its own spec). */
  recorder: {} as object,
  recorderAsked: null as null | {
    live: boolean;
    notesShown: () => boolean;
    onViewNotes: () => void;
  },
  toast: vi.fn(),
  headDraft: null as unknown,
  /** The chapter's paid-write hold, or `null`. */
  hold: null as string | null,
  /** How wide the page is, unmeasured in a test. */
  width: null as number | null,
}));

// Who has Frapp Intelligence, and what the row does, is `ask-from.spec.tsx`'s.
const askRow = vi.hoisted(() => ({
  shown: false,
  start: vi.fn<(kind: string, id: string) => void>(),
}));
/** Whether the open chapter is chat only (#8877). */
const plan = vi.hoisted(() => ({ chatOnly: false }));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => plan.chatOnly,
  useReadOnlyNotice: () =>
    plan.chatOnly
      ? { title: "Read only", meta: "Northfield's plan ended October 31" }
      : null,
}));
vi.mock("../ask/ask-from", () => ({
  useAskAboutRow: (kind: string, id: string | null) =>
    askRow.shown && id
      ? { label: ASK_COPY.ask_here, onSelect: () => askRow.start(kind, id) }
      : null,
}));
// Start minutes is `minutes-start.spec.tsx`'s; it doesn't show here.
vi.mock("./event-recorder", () => ({
  useEventRecorder: (asked: NonNullable<typeof state.recorderAsked>) => {
    state.recorderAsked = asked;
    return state.recorder;
  },
}));
vi.mock("./minutes-start", () => ({
  useMinutesStartButton: (_page: unknown, options: { onRecord?: unknown }) => {
    state.minutesStartOptions = options;
    return state.minutesStart;
  },
}));
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: state.width }),
}));
// Attachments are `event-attachments.spec.tsx`'s.
vi.mock("./event-attachments", () => ({ EventAttachments: () => null }));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("next/navigation", async () => {
  const { useAddressSearchParams } =
    await import("@/tests/address-search-params");
  return {
    usePathname: () => {
      useAddressSearchParams();
      return window.location.pathname;
    },
    useRouter: () => ({ push: state.push, replace: vi.fn() }),
    useSearchParams: useAddressSearchParams,
  };
});
vi.mock("@repo/hooks/minutes-not-yet", () => ({
  useMinutesNotYet: () => ({ status: "hidden" }),
}));
// Minutes are `event-minutes.spec.tsx`'s; these events have none, except
// where Send minutes in chat (#7285, #8187) is checked, whose tabs are drawn by none.
vi.mock("@repo/hooks/event-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-minutes")>()),
  useEventMinutes: () => state.minutes,
  useMinutesPeople: () => null,
}));
vi.mock("./event-minutes", () => ({
  EventMinutes: (props: object) => {
    state.minutesSlot = props;
    return null;
  },
}));
vi.mock("./take-attendance", () => ({
  AttendanceMarking: () => <p>Marking attendance</p>,
}));
// Who can read the minutes (#7891): what the chip says is
// `event-minutes.spec.tsx`'s; here, which minutes the head names.
vi.mock("../minutes/minutes-readers", () => ({
  MinutesProperties: ({ meeting }: { meeting: { id: string } }) => (
    <p>Readers of {meeting.id}</p>
  ),
  MinutesFoot: ({
    meeting,
    writtenBy,
  }: {
    meeting: { id: string };
    writtenBy: string | null;
  }) => (
    <p>
      {writtenBy} Read by who can read {meeting.id}
    </p>
  ),
}));
// What minutes say, and how they are typed, is `event-minutes.spec.tsx`'s.
vi.mock("../minutes/minutes-read", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../minutes/minutes-read")>()),
  MinutesRead: () => <p>The minutes</p>,
}));
vi.mock("../minutes/minutes-writing", () => ({
  MinutesWriting: () => <p>The draft</p>,
}));
vi.mock("../minutes/minutes-editor", () => ({
  MinutesStaleBanner: () => null,
}));
vi.mock("../chat/forward-picker", () => ({
  // A stand-in that names what it asks and picks where it is told to: what
  // the picker lists is its own spec's.
  ForwardPicker: ({
    open,
    title,
    onPick,
  }: {
    open: boolean;
    title: string;
    onPick: (to: { id: string; label: string; direct: boolean }) => void;
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        <button
          onClick={() =>
            onPick({ id: "c2", label: "#brothers", direct: false })
          }
        >
          to brothers
        </button>
      </div>
    ) : null,
}));
// The agenda's rows are `event-agenda.spec.tsx`'s; most events here draw
// none, and the tab test draws one with only New business.
vi.mock("@repo/hooks/event-agenda", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-agenda")>()),
  useEventAgenda: () => state.agenda,
}));
vi.mock("@repo/hooks/event-head-edit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-head-edit")>()),
  useEventHeadEdit: () => ({
    ready: state.headReady,
    draft: state.headDraft,
    problem: state.headProblem,
    failure: state.headFailure,
    pending: null,
    asking: null,
    save: state.headSave,
    answer: vi.fn(),
    cancel: vi.fn(),
    clearProblem: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/event-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-page")>()),
  useEventPage: () => state.page,
  useStartNow: () => ({
    start: state.startNow,
    pending: state.startNowPending,
  }),
}));
const eventMenuState = vi.hoisted(() => ({ permissions: [] as string[] }));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  // The hook's own rule and its Meetings gate are held by its spec in
  // `@repo/hooks`.
  useEventRecordingNow: (eventId: string, options?: { enabled?: boolean }) => {
    state.liveRecordingsAsked = options ?? null;
    return (
      !!options?.enabled &&
      state.liveRecordings.some((row) => row.event_id === eventId)
    );
  },
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useDeleteEvent: () => ({ mutate: vi.fn(), isPending: false }),
  useMyPermissions: () => ({
    data: { permissions: eventMenuState.permissions },
  }),
  useDecideEventExcuse: () => ({ mutate: state.decide, isPending: false }),
  useSendEventExcuse: () => ({ mutateAsync: state.send, isPending: false }),
  useEditEventExcuse: () => ({ mutateAsync: state.edit, isPending: false }),
  useWithdrawEventExcuse: () => ({ mutate: state.withdraw, isPending: false }),
  useViewerUserId: () => "u1",
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));

type Ready = Extract<EventPageData, { status: "ready" }>;

const person = (userId: string, came: boolean, excused = false) => ({
  userId,
  name: userId,
  avatarUrl: null,
  came,
  late: false,
  excused,
});

function ready(overrides: Partial<Ready> = {}): Ready {
  return {
    status: "ready",
    answered: true,
    unread: null,
    event: {
      id: "e1",
      name: "Chapter",
      location: "Third Floor Lounge",
    } as Ready["event"],
    phase: "upcoming",
    ticket: { color: "plain", picture: "gavel" },
    studySession: false,
    required: true,
    when: { day: "Sunday, December 6", time: "6:48 – 7:48 PM" },
    labels: [
      { word: "Chapter meeting", ink: "plain" },
      { word: "Required", ink: "bad" },
      { word: "Repeats every Sunday", ink: "plain" },
      { word: "10 points", ink: "plain" },
    ],
    description: null,
    attachments: [],
    askSubtitle: "Chapter · Sunday, December 6 · 6:48 PM",
    canEdit: false,
    canUpdateEvents: false,
    canTakeAttendance: false,
    attendanceAction: null,
    attendanceComplete: false,
    count: null,
    countComing: null,
    startNow: null,
    excuses: null,
    myExcuse: { kind: "offer" },
    peopleFailed: null,
    people: {
      kind: "invitees",
      rows: [person("Ben Carver", false), person("Owen Park", false)],
      count: "2 people",
    },
    ...overrides,
  };
}

/** The recorder as it hands the page nothing: this window records no meeting. */
const noRecorder = {
  capsule: null,
  holding: false,
  underWay: false,
  coming: false,
  here: false,
  recording: false,
  notes: undefined,
  status: undefined,
  dialogs: null,
  record: undefined,
};

beforeEach(() => {
  plan.chatOnly = false;
  state.recorder = noRecorder;
  state.hold = null;
  state.width = null;
  setAddress("/events?event=e1");
  state.liveRecordings = [];
  state.liveRecordingsAsked = null;
  eventMenuState.permissions = [];
  state.minutes = { status: "none" };
  state.headProblem = null;
  state.headFailure = null;
  state.headReady = true;
  state.minutesStart = {
    shown: false,
    reading: false,
    draftId: null,
    node: null,
  };
  state.toast.mockReset();
  state.headDraft = null;
  state.headSave.mockReset();
  state.headSave.mockResolvedValue(true);
  receiveStagedCard("none", () => {})();
  for (const fn of [
    state.decide,
    state.send,
    state.edit,
    state.withdraw,
    state.push,
  ]) {
    fn.mockReset();
  }
});
afterEach(cleanup);

describe("the event page", () => {
  it("draws the head and Who's coming for a member before it starts", () => {
    state.page = ready();
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Chapter" }),
    ).toBeTruthy();
    expect(screen.getByText("Chapter meeting")).toBeTruthy();
    expect(screen.getByText("Sunday, December 6")).toBeTruthy();
    expect(screen.getByText("6:48 – 7:48 PM")).toBeTruthy();
    expect(screen.getByText("Third Floor Lounge")).toBeTruthy();
    // What it is, in a word each.
    for (const word of ["Required", "Repeats every Sunday", "10 points"]) {
      expect(screen.getByText(word)).toBeTruthy();
    }
    expect(screen.getByText("Who's coming")).toBeTruthy();
    expect(screen.getByText("Owen Park")).toBeTruthy();
    // No Edit for a member, and no attendance yet.
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByText("Happening now")).toBeNull();
  });

  it("holds who is here and its buttons in one place until both are read", () => {
    const live = {
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: "Take attendance",
    } as const;
    state.page = ready({ ...live, countComing: "comingShare" });
    const { rerender } = render(<EventPage eventId="e1" />);
    const waits = () =>
      screen.queryByRole("status", { name: "Loading the event" });
    expect(waits()).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: "Take attendance" }),
    ).toBeNull();
    // Whose minutes these are is still out: Take attendance waits beside it.
    state.page = ready({
      ...live,
      count: { words: "2 of 4 here", share: 0.5 },
    });
    state.minutesStart = {
      shown: true,
      reading: true,
      draftId: null,
      node: null,
    };
    rerender(<EventPage eventId="e1" />);
    expect(waits()).not.toBeNull();
    state.minutesStart = {
      shown: true,
      reading: false,
      draftId: null,
      node: null,
    };
    rerender(<EventPage eventId="e1" />);
    expect(waits()).toBeNull();
    expect(
      screen.getByRole("button", { name: "Take attendance" }),
    ).toBeTruthy();
  });

  it("holds no buttons for a member who gets none, so nothing moves when it is read", () => {
    state.page = ready({ phase: "live", countComing: "coming" });
    render(<EventPage eventId="e1" />);
    expect(
      screen.queryByRole("status", { name: "Loading the event" }),
    ).toBeNull();
  });

  it("holds Add where and Add details for an officer until they can be changed", () => {
    state.page = ready({
      canEdit: true,
      event: { id: "e1", name: "Chapter" } as Ready["event"],
    });
    state.headReady = false;
    const { rerender } = render(<EventPage eventId="e1" />);
    expect(screen.getByText("Add where")).toBeTruthy();
    expect(screen.getByText("Add details")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add where" })).toBeNull();
    state.headReady = true;
    rerender(<EventPage eventId="e1" />);
    expect(screen.getByRole("button", { name: "Add where" })).toBeTruthy();
    // A member is never shown either.
    state.page = ready({
      event: { id: "e1", name: "Chapter" } as Ready["event"],
    });
    rerender(<EventPage eventId="e1" />);
    expect(screen.queryByText("Add where")).toBeNull();
  });

  it("stays up when its own read fails, and says so with Try again", () => {
    const retry = vi.fn();
    state.page = ready({
      answered: false,
      unread: {
        error: new TypeError("Failed to fetch"),
        retrying: false,
        retry,
      },
    });
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Third Floor Lounge")).toBeTruthy();
    const said = state.toast.mock.calls.at(-1)![0] as {
      line: string;
      retry?: () => void;
    };
    expect(said.line).toBe("Couldn't load this event");
    said.retry!();
    expect(retry).toHaveBeenCalled();
  });

  it("asks to be excused, Send grey until there is a reason", async () => {
    state.page = ready();
    state.send.mockResolvedValue({});
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Ask to be excused" }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Chapter · Sunday, December 6 · 6:48 PM"),
    ).toBeTruthy();
    const send = within(dialog).getByRole("button", { name: "Send" });
    await user.click(send);
    expect(state.send).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole("textbox"), "family thing");
    await user.click(send);
    expect(state.send).toHaveBeenCalledWith({
      eventId: "e1",
      reason: "family thing",
    });
  });

  it("shows Draft restored on reopen after Escape, and Discard empties the reason", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Ask to be excused" }));
    const first = screen.getByRole("dialog");
    await user.type(within(first).getByRole("textbox"), "family thing");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ask to be excused" }));
    const reopened = screen.getByRole("dialog");
    expect(within(reopened).getByText("Draft restored")).toBeInTheDocument();
    expect(within(reopened).getByRole("textbox")).toHaveValue("family thing");
    await user.click(within(reopened).getByRole("button", { name: "Discard" }));
    expect(within(reopened).getByRole("textbox")).toHaveValue("");
    expect(within(reopened).queryByText("Draft restored")).toBeNull();
  });

  it("opens the ask from a link's ?excuse=1, once", () => {
    state.page = ready();
    setAddress("/events?event=e1&excuse=1");
    render(<EventPage eventId="e1" />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(window.location.search).toBe("?event=e1");
  });

  it("shows a sent excuse with Edit and Withdraw", async () => {
    state.page = ready({
      myExcuse: {
        kind: "sent",
        status: "PENDING",
        title: "You asked to be excused",
        reason: "Family event out of town.",
        meta: "Sent today at 2:10 PM · Waiting on Tess Vaughn",
        detail: null,
        canEdit: true,
        canWithdraw: true,
      },
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("You asked to be excused")).toBeTruthy();
    expect(
      screen.getByText("Sent today at 2:10 PM · Waiting on Tess Vaughn"),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(state.withdraw).toHaveBeenCalledWith(
      { eventId: "e1" },
      expect.anything(),
    );
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("textbox")).toHaveProperty(
      "value",
      "Family event out of town.",
    );
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("gives the organizer who is here, the excuses, and People to mark it", async () => {
    state.page = ready({
      phase: "live",
      required: false,
      canEdit: true,
      canTakeAttendance: true,
      attendanceAction: "Take attendance",
      myExcuse: { kind: "none" },
      count: { words: "2 of 4 here · 1 excused", share: 0.5 },
      excuses: {
        toDecide: 1,
        rows: [
          {
            userId: "u-devin",
            name: "Devin Okafor",
            status: "PENDING",
            meta: "Away for a family event · Sent Friday at 3:20 PM",
            decidable: true,
            mark: null,
          },
          {
            userId: "u-sam",
            name: "Sam Whitlock",
            status: "APPROVED",
            meta: "At a conference",
            decidable: false,
            mark: {
              status: "done",
              word: "Approved",
              detail: "Approved by Tess Vaughn",
            },
          },
        ],
      },
      people: {
        kind: "roster",
        count: "4 required",
        rows: [
          person("Marcus Hale", true),
          person("Jordan Ellis", true),
          person("Sam Whitlock", false, true),
          person("Ben Carver", false),
        ],
      },
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("2 of 4 here · 1 excused")).toBeTruthy();
    expect(screen.getByText("1 to decide")).toBeTruthy();
    // Take attendance is the page's one white button (#7006): it opens
    // People, where attendance is marked (Paul, 2026-12-14).
    await user.click(screen.getByRole("button", { name: "Take attendance" }));
    expect(window.location.search).toBe("?event=e1&tab=people");
    // The organizer changes the name where it is read (Paul, 2026-12-16).
    expect(
      screen.getByRole("button", { name: "Rename: Chapter" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Ask to be excused" }),
    ).toBeNull();

    // Only the waiting excuse is decided here.
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(state.decide).toHaveBeenCalledWith(
      { eventId: "e1", userId: "u-devin", decision: "APPROVED" },
      expect.anything(),
    );

    // People is where the organizer marks it, in place of the roster.
    const people = screen.queryByRole("tab", { name: "People" });
    if (people) await user.click(people);
    expect(screen.getByText("Marking attendance")).toBeTruthy();
    expect(screen.queryByText("4 required")).toBeNull();
  });

  it("keeps Take attendance while the organizer's list is still loading", async () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: "Take attendance",
      people: null,
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Take attendance" }));
    expect(window.location.search).toBe("?event=e1&tab=people");
  });

  it("drops Take attendance once everyone invited is marked, and keeps People for a change (#8045)", () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: "Take attendance",
      attendanceComplete: true,
      count: { words: "4 of 4 here", share: 1 },
      people: {
        kind: "roster",
        count: "4 required",
        rows: [person("Marcus Hale", true), person("Jordan Ellis", true)],
      },
    });
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("4 of 4 here")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Take attendance" }),
    ).toBeNull();
    // A mark that needs changing is still changed in People.
    expect(screen.getByText("Marking attendance")).toBeTruthy();
  });

  it("keeps Edit attendance after it, marked or not", () => {
    state.page = ready({
      phase: "past",
      canTakeAttendance: true,
      attendanceAction: "Edit attendance",
      attendanceComplete: true,
      count: { words: "4 of 4 came", share: null },
    });
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("4 of 4 came")).toBeTruthy();
  });

  it("says a phone is recording it, to everyone, only while it is on (#8045)", () => {
    state.liveRecordings = [
      { event_id: "another", user_id: "u9" },
      { event_id: "e1", user_id: "u9" },
    ];
    state.page = ready({
      phase: "live",
      count: { words: "Not marked", share: null },
    });
    const { unmount } = render(<EventPage eventId="e1" />);
    expect(state.liveRecordingsAsked).toEqual({ enabled: true });
    expect(screen.getByText("Recording")).toBeTruthy();
    unmount();

    // Another meeting's recording says nothing here.
    state.liveRecordings = [{ event_id: "another", user_id: "u9" }];
    const other = render(<EventPage eventId="e1" />);
    expect(screen.queryByText("Recording")).toBeNull();
    other.unmount();

    // Before and after, it isn't asked or said.
    state.liveRecordings = [{ event_id: "e1", user_id: "u9" }];
    state.page = ready({ phase: "past" });
    render(<EventPage eventId="e1" />);
    expect(state.liveRecordingsAsked).toEqual({ enabled: false });
    expect(screen.queryByText("Recording")).toBeNull();
  });

  it("opens on Read only while the chapter is chat only (#8877)", () => {
    plan.chatOnly = true;
    state.page = ready();
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByText("Northfield's plan ended October 31"),
    ).toBeInTheDocument();
  });

  it("gives no attendance button to a member while it is on", () => {
    state.page = ready({
      phase: "live",
      count: { words: "Not marked", share: null },
    });
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Not marked")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Take attendance" }),
    ).toBeNull();
  });

  it("offers Start now before it starts, asking once, then starts it", async () => {
    state.startNow.mockReset().mockResolvedValue(true);
    state.page = ready({
      canEdit: true,
      startNow: {
        question: "Start Chapter at 6:29 PM?",
        detail: "19 minutes early",
      },
    });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: "Start now" }));
    const dialog = screen.getByRole("dialog", {
      name: "Start Chapter at 6:29 PM?",
    });
    expect(within(dialog).getByText("19 minutes early")).toBeTruthy();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Not yet" }),
    );
    expect(state.startNow).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Start now" }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Start" }),
    );
    expect(state.startNow).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers no Start now when the page has none", () => {
    state.page = ready({ canEdit: true });
    render(<EventPage eventId="e1" />);
    expect(screen.queryByRole("button", { name: "Start now" })).toBeNull();
  });

  it("marks attendance in People once the meeting is over, beside who came (#7976)", async () => {
    state.page = ready({
      phase: "past",
      canTakeAttendance: true,
      attendanceAction: "Edit attendance",
      count: { words: "9 of 11 came", share: null },
      myExcuse: { kind: "none" },
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("9 of 11 came")).toBeTruthy();
    // People open a meeting that is over to read it (Paul, 2026-12-14): no
    // main button and no separate screen; People is where it is marked.
    expect(
      screen.queryByRole("button", { name: "Edit attendance" }),
    ).toBeNull();
    const more = screen.queryByRole("button", { name: /^More/ });
    if (more) {
      await user.click(more);
      expect(
        screen.queryByRole("menuitem", { name: /Edit attendance/ }),
      ).toBeNull();
      await user.keyboard("{Escape}");
    }
    const people = screen.queryByRole("tab", { name: "People" });
    if (people) await user.click(people);
    expect(screen.getByText("Marking attendance")).toBeTruthy();
  });

  it("takes an older Take attendance link to People", () => {
    setAddress("/events?event=e1&attend=1");
    state.page = ready({ phase: "live", attendanceAction: "Take attendance" });
    render(<EventPage eventId="e1" />);
    expect(window.location.search).toBe("?event=e1&tab=people");
  });

  it("says when the people couldn't be read, with a retry", async () => {
    const retry = vi.fn();
    state.page = ready({
      people: null,
      peopleFailed: { retry, retrying: false },
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Couldn't load who's on this event")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    expect(retry).toHaveBeenCalled();
  });

  it("says a gone event isn't available", () => {
    state.page = { status: "gone" };
    render(<EventPage eventId="e1" />);
    expect(screen.getByText(/This event isn't available/)).toBeTruthy();
    // No ticket says the name, so the header does.
    expect(screen.getByRole("heading", { name: "Event" })).not.toHaveClass(
      "fr:sr-only",
    );
  });
});

describe("Send minutes in chat on posted minutes (#7285, #8187)", () => {
  const MEETING = {
    id: "meeting-1",
    event_name: "Chapter",
    event_start_time: new Date(2026, 10, 29, 18, 48).toISOString(),
    meeting_type: "chapter",
    other_label: null,
  };
  const posted = (canEdit: boolean) => ({
    status: "posted",
    meeting: { ...MEETING, status: "posted", can_edit: canEdit },
    writtenBy: "Written by Elias Brandt.",
    parts: [],
    canEdit,
  });

  it("folds the minutes' own rows in, Delete minutes last (#7897)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = {
      ...posted(true),
      meeting: {
        ...MEETING,
        status: "posted",
        can_edit: true,
        can_delete: true,
        transcript: "Speaker 1: hello",
      },
    };
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    const rows = screen
      .getAllByRole("menuitem")
      .map((row) => row.textContent?.trim());
    expect(rows).toContain("Change minutes type");
    expect(rows).not.toContain("Edit details");
    expect(rows).toContain("Copy minutes link");
    expect(rows).toContain("Transcript");
    expect(rows.at(-1)).toBe("Delete minutes");
    expect(rows.indexOf("Send minutes in chat")).toBe(
      rows.indexOf("Copy minutes link") + 1,
    );
  });

  it("is offered to a reader who can't edit them, and asks where before anything is sent", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted(false);
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    expect(screen.queryByRole("menuitem", { name: /Edit minutes/ })).toBeNull();
    await userEvent.click(
      screen.getByRole("menuitem", { name: /Send minutes in chat/ }),
    );
    const picker = screen.getByRole("dialog", { name: "Send to" });
    await userEvent.click(
      within(picker).getByRole("button", { name: "to brothers" }),
    );
    expect(state.push).toHaveBeenCalledWith("/chat?channel=c2");
    const box = vi.fn();
    receiveStagedCard("c2", box)();
    expect(box.mock.calls).toMatchObject([
      [
        {
          kind: "minutes",
          recordId: "meeting-1",
          face: { title: "Chapter", mark: "minutes" },
          send: { via: "minutes", meetingId: "meeting-1" },
        },
      ],
    ]);
  });

  it("sits beside Edit minutes for whoever may edit them", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted(true);
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    expect(
      screen.getByRole("menuitem", { name: /Send minutes in chat/ }),
    ).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Edit minutes/ })).toBeTruthy();
  });

  it("isn't offered on a draft", async () => {
    state.page = ready({ phase: "past", canEdit: true });
    eventMenuState.permissions = ["*"];
    state.minutes = draftOf(MEETING);
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    expect(screen.getByRole("menuitem", { name: /Edit event/ })).toBeTruthy();
    expect(
      screen.queryByRole("menuitem", { name: /Send minutes in chat/ }),
    ).toBeNull();
  });
});

/** The author's own draft of a meeting's minutes. */
function draftOf(meeting: { id: string; event_name: string }) {
  const linked = { ...meeting, event_id: "e1" };
  return {
    status: "draft",
    meeting: linked,
    parts: [],
    editor: {
      meeting: linked,
      failure: null,
      dirty: false,
      saving: false,
      posting: false,
      stale: false,
      savedAt: null,
      save: vi.fn(),
      post: vi.fn(),
    },
  };
}

describe("who reads the minutes (#7891)", () => {
  const meeting = { id: "meeting-1", event_name: "Chapter" };

  it("says why a draft under its event didn't post", () => {
    state.page = ready({ phase: "past" });
    const draft = draftOf(meeting);
    state.minutes = {
      ...draft,
      editor: {
        ...draft.editor,
        failure: {
          kind: "post",
          line: "Couldn't post: too many",
          retry: false,
        },
        clearFailure: vi.fn(),
      },
    };
    render(<EventPage eventId="e1" />);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't post: too many",
      }),
    );
  });

  it("puts a draft's readers on its ticket, where they are picked before it posts", () => {
    state.page = ready({ phase: "past" });
    state.minutes = draftOf(meeting);
    render(<EventPage eventId="e1" />);
    const readers = screen.getByText("Readers of meeting-1");
    expect(
      readers.compareDocumentPosition(screen.getByText("The draft")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("holds the minutes' place while an ended meeting's load (#7607)", () => {
    state.page = ready({ phase: "past" });
    state.minutes = { status: "loading", coming: true };
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByRole("status", { name: MINUTES_PAGE_COPY.loading }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("ends posted minutes with who wrote them and who can read them", () => {
    state.page = ready({ phase: "past" });
    state.minutes = {
      status: "posted",
      meeting,
      parts: [],
      writtenBy: "Written by Elias Brandt.",
    };
    render(<EventPage eventId="e1" />);
    const foot = screen.getByText(/Written by Elias Brandt\..*meeting-1/);
    expect(
      screen.getByText("The minutes").compareDocumentPosition(foot) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Their ticket is the meeting's: nothing on it to pick.
    expect(screen.queryByText("Readers of meeting-1")).toBeNull();
  });

  it("names nobody while the meeting has no minutes", () => {
    state.page = ready({ phase: "past" });
    render(<EventPage eventId="e1" />);
    expect(screen.queryByText(/meeting-1/)).toBeNull();
  });
});

describe("the event's ⋯ (#7897)", () => {
  const rowsOf = () =>
    screen.getAllByRole("menuitem").map((row) => row.textContent?.trim());

  it("gives a member Copy link and Send in chat in its ⋯ (#8187)", async () => {
    state.page = ready({
      event: {
        id: "e1",
        name: "Chapter",
        start_time: "2026-12-06T23:48:00Z",
      } as Ready["event"],
    });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    expect(rowsOf()).toEqual(["Copy link", "Send in chat"]);
  });

  it("asks where with Send in chat, and that conversation opens with the event's card waiting (#8187)", async () => {
    state.page = ready({
      event: {
        id: "e1",
        name: "Chapter",
        start_time: "2026-12-06T23:48:00Z",
      } as Ready["event"],
    });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Send in chat" }),
    );
    const picker = screen.getByRole("dialog", { name: "Send to" });
    await userEvent.click(
      within(picker).getByRole("button", { name: "to brothers" }),
    );
    expect(state.push).toHaveBeenCalledWith("/chat?channel=c2");
    const box = vi.fn();
    receiveStagedCard("c2", box)();
    expect(box.mock.calls).toMatchObject([
      [
        {
          kind: "event",
          made: false,
          recordId: "e1",
          face: { title: "Chapter" },
          send: { via: "shareEvent", eventId: "e1" },
        },
      ],
    ]);
  });

  it("gives an exec Edit, Duplicate, Copy link, then Delete last, with no Edit button in the header (Paul, 2026-12-16)", async () => {
    eventMenuState.permissions = ["*"];
    state.page = ready({
      canEdit: true,
      event: {
        id: "e1",
        name: "Chapter",
        start_time: "2030-12-06T23:48:00Z",
      } as Ready["event"],
    });
    render(<EventPage eventId="e1" />);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    expect(rowsOf()).toEqual([
      "Edit event",
      "Duplicate",
      "Copy link",
      "Send in chat",
      "Delete event",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(state.push).toHaveBeenCalledWith("/events?new=1&duplicate=e1");
  });

  it("asks Frapp Intelligence about the event, before the deletes, for a member who has it (#8548)", async () => {
    askRow.shown = true;
    eventMenuState.permissions = ["*"];
    state.page = ready({
      canEdit: true,
      event: {
        id: "e1",
        name: "Chapter",
        start_time: "2030-12-06T23:48:00Z",
      } as Ready["event"],
    });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    expect(rowsOf()).toEqual([
      "Edit event",
      "Duplicate",
      "Copy link",
      "Send in chat",
      ASK_COPY.ask_here,
      "Delete event",
    ]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: ASK_COPY.ask_here }),
    );
    expect(askRow.start).toHaveBeenCalledWith("event", "e1");
    askRow.shown = false;
  });

  it("asks which events before deleting one of a series", async () => {
    eventMenuState.permissions = ["*"];
    state.page = ready({
      event: {
        id: "e1",
        name: "Chapter",
        start_time: "2030-12-06T23:48:00Z",
        recurrence_rule: "WEEKLY",
        parent_event_id: null,
      } as Ready["event"],
    });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete event" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Delete a repeating event",
    });
    expect(
      within(dialog).getByRole("radio", { name: /All upcoming events/ }),
    ).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Delete" })).toBeTruthy();
  });

  it("asks before Delete", async () => {
    eventMenuState.permissions = ["*"];
    state.page = ready({
      event: {
        id: "e1",
        name: "Chapter",
        start_time: "2030-12-06T23:48:00Z",
      } as Ready["event"],
    });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Delete event" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Delete this event?" }),
    ).toBeTruthy();
  });

  it("draws the event's details", () => {
    state.page = ready({ description: "Bring dues and the formal form." });
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Bring dues and the formal form.")).toBeTruthy();
  });
});

describe("changing the head in place (Paul, 2026-12-16)", () => {
  const editable = (overrides: Partial<Ready> = {}) =>
    ready({
      canEdit: true,
      event: {
        id: "e1",
        name: "Chapter",
        location: "Third Floor Lounge",
        description: null,
        start_time: "2030-12-06T23:48:00Z",
      } as unknown as Ready["event"],
      ...overrides,
    });

  it("gives a member the head to read, with nothing to press", () => {
    state.page = ready({
      description: "Bring dues.",
      event: {
        id: "e1",
        name: "Chapter",
        location: "Third Floor Lounge",
      } as Ready["event"],
    });
    render(<EventPage eventId="e1" />);
    expect(screen.queryByRole("button", { name: /^Rename/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Change when/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Change where/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Edit details/ })).toBeNull();
    expect(screen.getByText("Third Floor Lounge")).toBeTruthy();
    expect(screen.getByText("Bring dues.")).toBeTruthy();
  });

  it("renames it where the name is, saving on Enter", async () => {
    state.page = editable();
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Rename: Chapter" }));
    const field = screen.getByRole("textbox", { name: "Rename" });
    expect(field).toHaveProperty("value", "Chapter");
    await user.clear(field);
    await user.type(field, "Chapter meeting{Enter}");
    expect(state.headSave).toHaveBeenCalledTimes(1);
    const [part, change] = state.headSave.mock.calls[0]!;
    expect(part).toBe("name");
    expect(change({ name: "Chapter", location: "x" })).toEqual({
      name: "Chapter meeting",
      location: "x",
    });
    // The field closes, back to the words: nothing else on the page moved.
    expect(screen.queryByRole("textbox", { name: "Rename" })).toBeNull();
  });

  it("puts the name back on Escape, saving nothing", async () => {
    state.page = editable();
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Rename: Chapter" }));
    await user.type(screen.getByRole("textbox", { name: "Rename" }), " x");
    await user.keyboard("{Escape}");
    expect(state.headSave).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Rename: Chapter" }),
    ).toBeTruthy();
  });

  it("keeps the field open on what was typed when the save is refused", async () => {
    state.page = editable();
    state.headSave.mockResolvedValue(false);
    state.headProblem = { field: "name", text: "Add a name" };
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Rename: Chapter" }));
    const field = screen.getByRole("textbox", { name: "Rename" });
    await user.clear(field);
    await user.keyboard("{Enter}");
    expect(screen.getByRole("textbox", { name: "Rename" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Add a name");
  });

  it("changes where in place, and offers Add where and Add details when empty", async () => {
    state.page = editable({
      event: {
        id: "e1",
        name: "Chapter",
        location: null,
        description: null,
      } as unknown as Ready["event"],
    });
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    expect(screen.getByRole("button", { name: "Add details" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Add where" }));
    await user.type(
      screen.getByRole("textbox", { name: "Change where" }),
      "Library{Enter}",
    );
    const [part, change] = state.headSave.mock.calls[0]!;
    expect(part).toBe("where");
    expect(change({ location: "" })).toEqual({ location: "Library" });
  });

  it("saves the details on leaving the field, Enter making a new line", async () => {
    state.page = editable();
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Add details" }));
    const field = screen.getByRole("textbox", { name: "Edit details" });
    await user.type(field, "Bring dues.{Enter}Wear the pin.");
    expect(state.headSave).not.toHaveBeenCalled();
    await user.tab();
    const [part, change] = state.headSave.mock.calls[0]!;
    expect(part).toBe("details");
    expect(change({ description: "" })).toEqual({
      description: "Bring dues.\nWear the pin.",
    });
  });

  it("opens When's controls under the when, and saves the picked shape with Save", async () => {
    state.page = editable();
    state.headDraft = {
      name: "Chapter",
      date: "2030-12-06",
      endDate: "2030-12-06",
      startTime: "18:48",
      endTime: "19:48",
      allDay: false,
      timeTbd: false,
      lastDay: null,
    };
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(
      screen.getByRole("button", {
        name: "Change when: Sunday, December 6 · 6:48 – 7:48 PM",
      }),
    );
    const panel = screen.getByRole("dialog", { name: "When" });
    expect(within(panel).getByRole("button", { name: /^Day/ })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /^Starts/ })).toBeTruthy();
    await user.click(within(panel).getByRole("button", { name: "Save" }));
    const [part, change] = state.headSave.mock.calls[0]!;
    expect(part).toBe("when");
    expect(change({})).toMatchObject({ startTime: "18:48", endTime: "19:48" });
    expect(screen.queryByRole("dialog", { name: "When" })).toBeNull();
  });

  it("sends only When's own fields, over the event as it stands when saved", async () => {
    state.page = editable();
    state.headDraft = {
      name: "Chapter",
      location: "Third Floor Lounge",
      date: "2030-12-06",
      endDate: "2030-12-06",
      startTime: "18:48",
      endTime: "19:48",
      allDay: false,
      timeTbd: false,
      lastDay: null,
    };
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: /^Change when/ }));
    await user.click(
      within(screen.getByRole("dialog", { name: "When" })).getByRole("button", {
        name: "Save",
      }),
    );
    const [, change] = state.headSave.mock.calls[0]!;
    // Someone renamed it and moved it while the panel was open: those stay.
    expect(
      change({ name: "Renamed", location: "Library", startTime: "09:00" }),
    ).toMatchObject({
      name: "Renamed",
      location: "Library",
      startTime: "18:48",
      endTime: "19:48",
    });
  });

  it("keeps a field whose save failed open, says so in an error toast, and leaves focus where the person went", async () => {
    state.page = editable();
    state.headSave.mockResolvedValue(false);
    state.headFailure = "That change wasn't saved.";
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(
      screen.getByRole("button", { name: "Change where: Third Floor Lounge" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Change where" }),
      " B",
    );
    await user.click(screen.getByRole("button", { name: "Add details" }));
    await waitFor(() => expect(state.headSave).toHaveBeenCalled());
    const where = screen.getByRole("textbox", { name: "Change where" });
    expect(where).toHaveProperty("value", "Third Floor Lounge B");
    expect(document.activeElement).not.toBe(where);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", line: state.headFailure }),
    );
  });

  it("reads as a member's while writes are held, with a greyed Edit that says why", () => {
    state.page = editable();
    state.hold = "Billing needs attention";
    render(<EventPage eventId="e1" />);
    expect(screen.queryByRole("button", { name: /^Rename/ })).toBeNull();
    const edit = screen.getByRole("button", { name: /^Edit/ });
    expect(edit.getAttribute("aria-disabled")).toBe("true");
  });

  it("leaves the when as it was on Escape", async () => {
    state.page = editable();
    state.headDraft = {
      name: "Chapter",
      date: "2030-12-06",
      endDate: "2030-12-06",
      startTime: "18:48",
      endTime: "19:48",
      allDay: false,
      timeTbd: false,
      lastDay: null,
    };
    const user = userEvent.setup();
    render(<EventPage eventId="e1" />);
    await user.click(screen.getByRole("button", { name: /^Change when/ }));
    expect(screen.getByRole("dialog", { name: "When" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "When" })).toBeNull();
    expect(state.headSave).not.toHaveBeenCalled();
  });
});

/** A meeting's agenda with nothing on it yet. */
const emptyAgenda = () => ({
  visible: true,
  count: 0,
  own: [],
  newBusiness: [],
  reshape: false,
  adds: false,
  full: false,
  waiting: false,
  canEdit: true,
  progress: null,
  suggestions: null,
  add: vi.fn(),
});

describe("the agenda in its own tab (Paul, 2026-12-14)", () => {
  afterEach(() => {
    state.agenda = { visible: false };
  });

  it("opens a meeting with no minutes on Agenda, New business inside it, People beside it", () => {
    state.page = ready({ phase: "live" });
    state.agenda = emptyAgenda();
    render(<EventPage eventId="e1" />);
    const tabs = within(screen.getByRole("tablist", { name: "Chapter" }))
      .getAllByRole("tab")
      .map((tab) => tab.textContent);
    expect(tabs).toEqual(["Agenda", "People"]);
    expect(
      screen.getByRole("tab", { name: "Agenda" }).getAttribute("aria-selected"),
    ).toBe("true");
    // New business is in the Agenda tab, never under every tab.
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("New business")).toBeTruthy();
    // The tab names it, so the panel doesn't say Agenda again.
    expect(within(panel).queryByRole("heading", { name: "Agenda" })).toBeNull();
  });
});

/** The event beside Calendar's list, as the shell draws it. */
const beside = (form?: "narrow") =>
  inShell({
    at: "/events?day=2026-12-06&event=e1",
    form,
    draw: ({ address }) =>
      address.includes("event=") ? <EventPage eventId="e1" /> : <p>The days</p>,
  });

// Paul, 2026-12-16: "I'd like to be able to open events in the sidebar next
// to the main calendar page" (#8138).
describe("beside Calendar's list (#8138)", () => {
  const head = () => screen.getByRole("heading", { level: 1 });

  it("has an X and no back arrow, and closes to the day it was on", async () => {
    state.page = ready();
    beside();
    expect(spotOf(head())).toBe("side");
    expect(spotOf(screen.getByText("The days"))).toBe("middle");
    expect(screen.queryByRole("button", { name: /^Back/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    expect(shown()).toMatchObject({
      address: "/events?day=2026-12-06",
      over: null,
    });
  });

  it("takes the middle from the list, and then the window", async () => {
    state.page = ready();
    beside();
    const expand = () =>
      userEvent.click(screen.getByRole("button", { name: "Expand Chapter" }));
    await expand();
    expect(spotOf(head())).toBe("middle");
    expect(spotOf(screen.getByText("The days"))).toBe("side");
    await expand();
    expect(spotOf(screen.getByText("The days"))).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Calendar" }),
    );
    expect(shown().address).toBe("/events?day=2026-12-06");
  });

  it("takes the list's place in a narrow window, with a back arrow to it", async () => {
    state.page = ready();
    beside("narrow");
    expect(spotOf(head())).toBe("middle");
    expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Calendar" }),
    );
    expect(shown().address).toBe("/events?day=2026-12-06");
  });
});

// Paul, 2026-12-15: "the recorder sits in the top bar; everything else stays
// where it was" (#8011). What the recorder does is `event-recorder.spec.tsx`'s.
describe("recording the meeting in this window (#8011)", () => {
  const live = {
    phase: "live",
    count: { words: "12 of 18 here", share: 0.6 },
    canTakeAttendance: true,
    attendanceAction: "Take attendance",
  } as const;
  const record = vi.fn();
  const recording = {
    ...noRecorder,
    capsule: (row: boolean) => <p>{row ? "Recorder row" : "Recorder"}</p>,
    holding: true,
    underWay: true,
    coming: true,
    here: true,
    recording: true,
    notes: <p>The notes taken</p>,
    dialogs: <p>The recorder’s questions</p>,
    record,
  };
  const ownDraft = () => draftOf({ id: "meeting-1", event_name: "Chapter" });
  const postMinutes = () =>
    screen.queryByRole("button", { name: MINUTES_PAGE_EDITOR_COPY.post });
  const startMinutes = () => {
    state.minutesStart = {
      shown: true,
      reading: false,
      draftId: null,
      node: <button type="button">Start minutes</button>,
    };
  };
  const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
  it("tells the recorder the meeting is on, and offers no Record over one it only keeps (#8890)", () => {
    state.page = ready(live);
    startMinutes();
    state.recorder = { ...noRecorder, record };
    const { rerender } = render(<EventPage eventId="e1" />);
    expect(state.recorderAsked?.live).toBe(true);
    expect(state.minutesStartOptions.onRecord).toBe(record);
    state.recorder = { ...noRecorder, record, here: true };
    rerender(<EventPage eventId="e1" />);
    expect(state.minutesStartOptions.onRecord).toBeUndefined();
    state.page = ready({ phase: "past" });
    rerender(<EventPage eventId="e1" />);
    expect(state.recorderAsked?.live).toBe(false);
  });
  afterEach(() => {
    state.agenda = { visible: false };
  });

  it("puts the recorder beside the page's own buttons, Start minutes aside, Take attendance where it was", () => {
    startMinutes();
    state.page = ready(live);
    state.recorder = recording;
    state.liveRecordings = [{ event_id: "e1", user_id: "u1" }];
    beside();
    const capsule = screen.getByText("Recorder");
    expect(
      capsule.compareDocumentPosition(
        screen.getByRole("button", { name: /^Close/ }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start minutes" })).toBeNull();
    screen.getByRole("button", { name: "Take attendance" });
    // The top bar says it: no second "Recording" beside who is here.
    expect(screen.queryByText("Recording")).toBeNull();
    // Its notice and questions are drawn on this page.
    expect(screen.getByText("The recorder’s questions")).toBeTruthy();
  });

  it("keeps the recorder in the bar when the minutes gain words meanwhile, Post aside for it", () => {
    state.page = ready(live);
    state.recorder = recording;
    state.minutes = ownDraft();
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Recorder")).toBeTruthy();
    expect(postMinutes()).toBeNull();
  });

  // The review of #8011: with the meeting over, a recording being drafted,
  // or one that never went, took away the only way to post.
  it("offers Post on a draft once the meeting is over, whatever its recording is doing", () => {
    state.recorder = {
      ...noRecorder,
      underWay: true,
      coming: true,
      status: <p>Drafting minutes</p>,
    };
    state.minutes = ownDraft();
    state.page = ready({ phase: "past" });
    const { unmount } = render(<EventPage eventId="e1" />);
    expect(postMinutes()).toBeTruthy();
    unmount();
    // While it is on it waits, as the phone's bar does.
    state.page = ready(live);
    render(<EventPage eventId="e1" />);
    expect(postMinutes()).toBeNull();
  });

  it("has no held Edit take Pause's place while it records", () => {
    state.page = ready({ ...live, canEdit: true });
    state.hold = "Billing needs attention";
    state.recorder = recording;
    const { unmount } = render(<EventPage eventId="e1" />);
    expect(screen.getByText("Recorder")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: EVENT_PAGE_WORDS.edit }),
    ).toBeNull();
    unmount();
    state.recorder = noRecorder;
    render(<EventPage eventId="e1" />);
    expect(
      screen.getByRole("button", { name: EVENT_PAGE_WORDS.edit }),
    ).toBeTruthy();
  });

  it("stops saying Recording once it is ended here, whatever the server has heard", () => {
    state.page = ready(live);
    state.liveRecordings = [{ event_id: "e1", user_id: "u1" }];
    // Ended with no connection: kept here, and the server still counts it.
    state.recorder = {
      ...noRecorder,
      underWay: true,
      here: true,
      status: <p>Waiting for a connection</p>,
    };
    render(<EventPage eventId="e1" />);
    expect(screen.queryByText("Recording")).toBeNull();
  });

  it("tells the minutes' slot a recording is on its way", () => {
    state.page = ready(live);
    state.recorder = recording;
    const { rerender } = render(<EventPage eventId="e1" />);
    expect(state.minutesSlot.recordingComing).toBe(true);
    state.recorder = { ...noRecorder };
    rerender(<EventPage eventId="e1" />);
    expect(state.minutesSlot.recordingComing).toBe(false);
  });

  it("draws it as a row under the bar where the bar has no room", () => {
    state.page = ready(live);
    state.recorder = recording;
    state.width = 360;
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Recorder row")).toBeTruthy();
    expect(screen.queryByText("Recorder")).toBeNull();
  });

  it("adds Notes to the tabs while it records, and tells the recorder which tab is open", async () => {
    state.agenda = emptyAgenda();
    state.page = ready(live);
    state.recorder = recording;
    const { rerender } = render(<EventPage eventId="e1" />);
    expect(tabs()).toEqual(["Agenda", "Notes", "People"]);
    expect(state.recorderAsked?.notesShown()).toBe(false);
    act(() => setAddress("/events?event=e1&tab=notes"));
    rerender(<EventPage eventId="e1" />);
    expect(screen.getByText("The notes taken")).toBeTruthy();
    expect(state.recorderAsked?.notesShown()).toBe(true);
    // A note saved from another tab leads here.
    act(() => setAddress("/events?event=e1&tab=people"));
    act(() => state.recorderAsked?.onViewNotes());
    expect(window.location.search).toBe("?event=e1&tab=notes");
  });

  it("offers Record from Start minutes, except while another device records it", () => {
    startMinutes();
    state.page = ready(live);
    state.recorder = { ...noRecorder, record };
    const { unmount } = render(<EventPage eventId="e1" />);
    screen.getByRole("button", { name: "Start minutes" });
    expect(state.minutesStartOptions.onRecord).toBe(record);
    unmount();
    state.liveRecordings = [{ event_id: "e1", user_id: "u9" }];
    render(<EventPage eventId="e1" />);
    expect(state.minutesStartOptions.onRecord).toBeUndefined();
    screen.getByRole("button", { name: "Start minutes" });
    expect(screen.getByText("Recording")).toBeTruthy();
  });

  // Paul, 2026-12-16 (#7990): nothing to start once the minutes are coming.
  it("says where the recording stands above the tabs once it has stopped, with nothing left to start", () => {
    startMinutes();
    state.page = ready(live);
    state.recorder = {
      ...noRecorder,
      underWay: true,
      status: <p>Sending recording 52%</p>,
    };
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Sending recording 52%")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start minutes" })).toBeNull();
  });

  it("keeps a recording's way on when the event itself can't be read", () => {
    state.recorder = { ...noRecorder, status: <p>Not sent yet</p> };
    for (const page of [
      { status: "loading" },
      { status: "gone" },
      { status: "error", error: null, retrying: false, retry: vi.fn() },
    ]) {
      state.page = page;
      const { unmount } = render(<EventPage eventId="e1" />);
      expect(screen.getByText("Not sent yet")).toBeTruthy();
      unmount();
    }
  });
});
