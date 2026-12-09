import { handedEventFormName } from "@repo/chat-core/event-form";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EventMinutes,
  MinutesPartPage as MinutesPartData,
  PostedMinutes,
} from "@repo/hooks/event-minutes";
import type { EventPage as EventPageData } from "@repo/hooks/event-page";
import { transcriptTurns } from "@repo/validation";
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
  people: null as unknown,
  part: { status: "loading" } as unknown,
  params: new URLSearchParams(),
  replace: vi.fn(),
  push: vi.fn(),
  close: vi.fn(),
  routerPush: vi.fn(),
  assign: vi.fn(),
  pushHref: vi.fn(),
  canCreateEvents: false,
}));

// Opening today's pages (a task, the minutes editor) replaces the document;
// jsdom's real `location.assign` throws "not implemented".
Object.defineProperty(window, "location", {
  value: { ...window.location, assign: state.assign },
  writable: true,
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.routerPush }),
  useSearchParams: () => state.params,
}));
vi.mock("@/lib/address/address", () => ({
  replaceAddress: state.replace,
  pushAddress: state.push,
  closeAddress: state.close,
  pushAddressHref: state.pushHref,
}));
// The slot's states while nothing is posted are `minutes-not-yet.spec.tsx`'s.
vi.mock("@repo/hooks/minutes-not-yet", () => ({
  useMinutesNotYet: () => ({ status: "hidden" }),
}));
vi.mock("@repo/hooks/event-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-minutes")>()),
  useEventMinutes: () => state.minutes,
  useMinutesPeople: () => state.people,
  useMinutesPart: () => state.part,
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
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // `/events` reads who may open its forms (#7008); none opens here.
  useMyPermissions: () => ({ data: { permissions: [] } }),
  useDecideEventExcuse: () => ({ mutate: vi.fn(), isPending: false }),
  useSendEventExcuse: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useEditEventExcuse: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useWithdrawEventExcuse: () => ({ mutate: vi.fn(), isPending: false }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
// Who may make an event, for a Coming up date's Add to Calendar (#7008).
vi.mock("@repo/hooks/coming-up-tracking", () => ({
  useComingUpTracking: () => ({ canCreateEvents: state.canCreateEvents }),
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
  event: { id: "e1", name: "Chapter" } as Ready["event"],
  phase: "past",
  type: { name: "Chapter meeting", color: null },
  required: false,
  when: "Sunday, November 29 · 6:48 – 7:48 PM",
  meta: "43 of 50 came",
  askSubtitle: "Chapter · Sunday, November 29 · 6:48 PM",
  canEdit: false,
  canTakeAttendance: false,
  attendanceAction: null,
  cameLine: null,
  live: null,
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
  return { index, title, meta, status, faces: [], mine, taskId };
}

function posted(overrides: Partial<PostedMinutes> = {}): EventMinutes {
  return {
    status: "posted",
    meeting: { id: "m1", event_name: "Chapter" } as PostedMinutes["meeting"],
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
        decision("Formal moves to Saturday, February 20", "Moved for the venue."),
        decision("$600 for twelve new study room chairs", "From the house fund."),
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
      notTasks: [task(9, "Think about spring", null, "Nobody named yet · Not a task")],
      mine: 2,
    },
    ...overrides,
  } as EventMinutes;
}

beforeEach(() => {
  state.page = page;
  state.minutes = { status: "none" };
  state.people = { status: "ready", missed: [], came: [], edit: null };
  state.part = { status: "loading" };
  state.params = new URLSearchParams("event=e1");
  for (const fn of [
    state.replace,
    state.push,
    state.close,
    state.routerPush,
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
      screen.getByText(
        "Minutes posted by Elias Brandt at 10:05 PM · 43 of 50 came",
      ),
    ).toBeTruthy();
    const tabs = screen.getByRole("tablist", { name: "Minutes of Chapter" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Summary", "Notes", "Tasks", "People"]);
    expect(screen.getByRole("tab", { name: "Summary" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Yours from this meeting")).toBeTruthy();
    expect(screen.getByText("Submit your spring housing form")).toBeTruthy();
    expect(screen.getByText("Due Thursday, December 3")).toBeTruthy();
    expect(screen.getByText("Formal moves to Saturday, February 20.")).toBeTruthy();
    // A date with its event opens it; one without doesn't.
    expect(
      screen.getByRole("link", { name: "Friday, December 4" }).getAttribute("href"),
    ).toContain("e2");
    expect(screen.getByText("Power Point Night · On the calendar")).toBeTruthy();
    // A Yours row opens the task it became; one with no task isn't a button.
    expect(
      screen.queryByRole("link", { name: "Submit your spring housing form" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Wednesday, December 9" })).toBeNull();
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
    expect(screen.queryByRole("button", { name: "Add to Calendar" })).toBeNull();
    unmount();
    state.canCreateEvents = true;
    render(<EventPage eventId="e1" />);
    // Only the date with no event: Power Point Night is already on it.
    const adds = screen.getAllByRole("button", { name: "Add to Calendar" });
    expect(adds).toHaveLength(1);
    await userEvent.click(adds[0]!);
    expect(state.routerPush).toHaveBeenCalledWith("/events?new=1&day=2026-12-09");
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

    expect(screen.getByText("Whether seniors keep their parking spots")).toBeTruthy();
    expect(screen.getByText("Tabled from Sunday, November 22")).toBeTruthy();
    expect(screen.getByText("20 topics")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Transcript" }));
    expect(state.push).toHaveBeenCalledWith({ part: "transcript" });
  });

  it("offers Edit minutes in the ⋯ only to whoever may edit them", async () => {
    state.minutes = posted();
    const { unmount } = render(<EventPage eventId="e1" />);
    expect(screen.queryByRole("button", { name: /^More/ })).toBeNull();
    unmount();
    state.minutes = posted({ canEdit: true });
    render(<EventPage eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^More/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: /Edit minutes/ }));
    expect(state.pushHref).toHaveBeenCalledWith("/events?minutes=m1");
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
    expect(screen.getByRole("heading", { level: 1, name: "Announcements" })).toBeTruthy();
    expect(screen.getByText("Housing forms are due Thursday")).toBeTruthy();
    expect(screen.getByText("Treasurer:", { exact: false })).toBeTruthy();
  });

  it("ignores a part it doesn't know, and opens the event", () => {
    state.params = new URLSearchParams("event=e1&part=decisions");
    render(<EventsPlace />);
    expect(screen.getByRole("heading", { level: 1, name: "Chapter" })).toBeTruthy();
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
    expect(screen.getByRole("heading", { level: 2, name: "Kitchen crews" })).toBeTruthy();
    expect(screen.getByText("Three on a crew")).toBeTruthy();
  });

  it("finds in the transcript, marking the words, and says when nothing matches", async () => {
    state.params = new URLSearchParams("event=e1&part=transcript");
    state.part = transcript(
      "Elias Brandt: Next is kitchen crews.\nSpeaker 4: Does that mean more nights?",
    );
    render(<EventsPlace />);
    expect(screen.getByText("Chapter · Sunday, November 29 · 2 voices")).toBeTruthy();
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
    await userEvent.click(screen.getByRole("button", { name: /Back to Chapter/ }));
    expect(state.close).toHaveBeenCalledWith(["part"]);
  });

  it("says when the part isn't in these minutes", () => {
    state.params = new URLSearchParams("event=e1&part=old_business");
    state.part = { status: "gone" };
    render(<EventsPlace />);
    expect(screen.getByText("This part of the minutes isn't here.")).toBeTruthy();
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
    expect(screen.getByText("Nobody named yet · Not a task")).toBeTruthy();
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

  it("shows who came and who didn't, with Edit attendance for the taker", async () => {
    state.minutes = posted();
    state.page = {
      ...page,
      attendanceAction: "Edit attendance",
      cameLine: "2 of 4 came",
    };
    state.people = {
      status: "ready",
      missed: [
        { userId: "u3", name: "Sam Whitlock", avatarUrl: null, status: "excused" },
        { userId: "u4", name: "Ben Carver", avatarUrl: null, status: "absent" },
      ],
      came: [
        { userId: "u1", name: "Marcus Hale", avatarUrl: null, status: "here" },
        { userId: "u2", name: "Jordan Ellis", avatarUrl: null, status: "late" },
      ],
      edit: { came: "2 of 4 came", action: "Edit attendance" },
    };
    state.params = new URLSearchParams("event=e1&tab=people");
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Didn't come")).toBeTruthy();
    expect(screen.getByText("Came")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Late" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Excused" })).toBeTruthy();
    // The past card and the page's own People moved into the tab.
    expect(screen.getAllByRole("button", { name: "Edit attendance" })).toHaveLength(1);
    expect(screen.queryByText("Who's coming")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Edit attendance" }));
    expect(state.push).toHaveBeenCalledWith({ attend: "1" });
  });

  it("says nothing about tasks until their marks are read", () => {
    state.minutes = posted({ tasks: { status: "loading" } });
    state.params = new URLSearchParams("event=e1&tab=tasks");
    render(<EventPage eventId="e1" />);
    expect(screen.getByLabelText("Loading the tasks")).toBeTruthy();
    expect(screen.queryByText(/Not a task/)).toBeNull();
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
      edit: null,
    };
    state.params = new URLSearchParams("event=e1&tab=people");
    render(<EventPage eventId="e1" />);
    expect(screen.getByText("Member 7")).toBeTruthy();
    expect(screen.queryByText("Member 8")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 10" }));
    expect(screen.getByText("Member 9")).toBeTruthy();
  });

  it("shows the page's own list in People while the taker's roster is on its way", () => {
    state.minutes = posted();
    state.page = { ...page, attendanceAction: "Edit attendance", people: null };
    state.people = { status: "waiting" };
    state.params = new URLSearchParams("event=e1&tab=people");
    render(<EventPage eventId="e1" />);
    // EventPeople's skeleton, in the tab; the past card keeps Edit attendance.
    expect(screen.getByLabelText("Who's coming")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Edit attendance" })).toHaveLength(1);
  });

  it("has no People tab where the chapter shows readers no attendance", () => {
    state.minutes = posted();
    state.people = null;
    render(<EventPage eventId="e1" />);
    expect(screen.queryByRole("tab", { name: "People" })).toBeNull();
    // The page keeps its own list.
    expect(screen.getByText("Who's coming")).toBeTruthy();
  });
});
