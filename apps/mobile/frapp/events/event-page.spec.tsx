import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventMinutes, MinutesPeople } from "@repo/hooks/event-minutes";
import type { EventPage } from "@repo/hooks/event-page";

/**
 * An event's screen on the phone (#7005), web's `EventPage`
 * (`apps/web/frapp/events/event-page.tsx`). What the page says for whom is
 * `useEventPage`'s, specified where it lives; these pin what the screen
 * draws from it and the writes its buttons make, in web's words.
 */
const state = vi.hoisted(() => ({
  page: { status: "loading" } as EventPage,
  minutes: { status: "none" } as EventMinutes,
  people: null as MinutesPeople | null,
  push: vi.fn(),
  send: vi.fn(),
  edit: vi.fn(),
  withdraw: vi.fn(),
  decide: vi.fn(),
  canAddEvents: false,
  hold: null as string | null,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: state.push }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
// Who may add a Coming up date to the calendar (#7008).
vi.mock("@repo/hooks/coming-up-tracking", () => ({
  useComingUpTracking: () => ({ canCreateEvents: state.canAddEvents }),
}));
// The Minutes bar is `recording.spec.tsx`'s; it doesn't show here.
vi.mock("@repo/hooks/meeting-capture", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/meeting-capture")>()),
  useMinutesBar: () => null,
}));
vi.mock("@repo/hooks/start-minutes", () => ({
  MinutesStartError: class extends Error {},
  useStartMinutes: () => ({ start: vi.fn(), isPending: false }),
}));
// The agenda is `event-agenda.spec.tsx`'s; these events draw none.
vi.mock("@repo/hooks/event-agenda", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-agenda")>()),
  useEventAgenda: () => ({ visible: false }),
}));
vi.mock("@repo/hooks/event-page", async () => {
  const actual = await vi.importActual<typeof import("@repo/hooks/event-page")>(
    "@repo/hooks/event-page",
  );
  return { ...actual, useEventPage: () => state.page };
});
vi.mock("@repo/hooks/event-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-minutes")>()),
  useEventMinutes: () => state.minutes,
  useMinutesPeople: () => state.people,
}));
// The slot for minutes not posted yet is `minutes-not-yet.spec.tsx`'s.
vi.mock("@repo/hooks/minutes-not-yet", () => ({
  useMinutesNotYet: () => ({ status: "hidden" }),
  useMinutesStartCard: () => null,
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const write = (fn: ReturnType<typeof vi.fn>) => ({
    mutate: fn,
    isPending: false,
  });
  return {
    ...names,
    EVENT_PEOPLE_SHOWN: 8,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({
      avatarTintFor: () => null,
      avatarFor: () => null,
      nameFor: (id: string) => id,
    }),
    useSendEventExcuse: () => write(state.send),
    useEditEventExcuse: () => write(state.edit),
    useWithdrawEventExcuse: () => write(state.withdraw),
    useDecideEventExcuse: () => write(state.decide),
  };
});

import { handedEventFormName } from "@repo/chat-core/event-form";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { EVENT_PAGE_COPY, MINUTES_PAGE_COPY } from "@repo/validation";
import { EventScreen } from "@/frapp/events/event-page";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

type Ready = Extract<EventPage, { status: "ready" }>;

const EVENT = { id: "e1", name: "Chapter" } as Ready["event"];

function ready(overrides: Partial<Ready>): Ready {
  return {
    status: "ready",
    event: EVENT,
    phase: "upcoming",
    type: { name: "Chapter meeting", color: null },
    required: true,
    when: "Sunday, December 6 · 6:48 – 7:48 PM",
    meta: "Every Sunday · 10 points",
    askSubtitle: "Chapter · Sunday, December 6 · 6:48 PM",
    canEdit: false,
    canTakeAttendance: false,
    attendanceAction: null,
    cameLine: null,
    live: null,
    excuses: null,
    myExcuse: { kind: "none" },
    people: { kind: "invitees", rows: [], count: "0 people" },
    peopleFailed: null,
    ...overrides,
  };
}

type Posted = Extract<EventMinutes, { status: "posted" }>;

/** Posted minutes as `useEventMinutes` answers them. Made-up words only. */
function posted(overrides: Partial<Posted>): Posted {
  return {
    status: "posted",
    meeting: { id: "m1", event_name: "Chapter" } as Posted["meeting"],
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
          date: "2026-12-12",
          day: "Saturday, December 12",
          text: "Gift Exchange",
          eventId: "e9",
        },
      ],
    },
    notes: {
      decisions: [
        {
          title: "Three people on each kitchen crew",
          vote: "Passed 31 to 5",
          text: "Every member takes three or four nights.",
        },
        {
          title: "Formal moves",
          vote: "Passed, nobody against",
          text: "The full text of the second.",
        },
        { title: "Third decision", vote: "", text: null },
        { title: "Fourth decision", vote: "", text: null },
        { title: "Fifth decision", vote: "", text: null },
      ],
      tabled: [
        { text: "A second washer", from: "Tabled from Sunday, November 22" },
      ],
      parts: [
        { part: "announcements", label: "Announcements", count: "12" },
        { part: "transcript", label: "Transcript", count: null },
      ],
    },
    tasks: {
      status: "ready",
      total: 7,
      open: [
        task(3, "Send the budget", "overdue", "Cy · Overdue", true, "t3"),
        task(4, "Book the hall", "todo", "Ben · Due Friday, December 11"),
        task(5, "Order shirts", "todo", "Dee"),
        task(6, "Call the caterer", "todo", "Eve"),
        task(7, "Print programs", "todo", "Flo"),
      ],
      overdue: 1,
      done: [task(8, "Book the DJ", "done", "Ada", true)],
      notTasks: [
        task(9, "Think about spring", null, "Nobody named yet · Not a task"),
      ],
      mine: 2,
    },
    ...overrides,
  };
}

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

function person(id: string, came = false, excused = false) {
  return {
    userId: id,
    name: `Name ${id}`,
    avatarUrl: null,
    came,
    late: false,
    excused,
  };
}

describe("an event's screen on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.page = { status: "loading" };
    state.minutes = { status: "none" };
    state.people = { status: "ready", missed: [], came: [], edit: null };
    state.canAddEvents = false;
    state.hold = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (askOnOpen = false) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <EventScreen eventId="e1" askOnOpen={askOnOpen} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    );
  const press = async (label: string) => {
    const [target] = labelled(label);
    expect(target, label).toBeDefined();
    await act(async () => target!.props.onPress());
  };
  const field = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === EVENT_PAGE_WORDS.askPlaceholder,
    );

  it("draws the head in web's order: type and Required, name, when, the quiet line", async () => {
    state.page = ready({});
    await draw();
    const lines = screenText(tree!).split("\n");
    const at = (line: string) => lines.indexOf(line);
    expect(at("Chapter meeting")).toBeGreaterThanOrEqual(0);
    expect(at("Chapter meeting")).toBeLessThan(at(EVENT_PAGE_COPY.required));
    expect(at(EVENT_PAGE_COPY.required)).toBeLessThan(at("Chapter"));
    expect(at("Chapter")).toBeLessThan(
      at("Sunday, December 6 · 6:48 – 7:48 PM"),
    );
    expect(at("Sunday, December 6 · 6:48 – 7:48 PM")).toBeLessThan(
      at("Every Sunday · 10 points"),
    );
  });

  it("asks to be excused from a sheet: Send stays held until there is a reason", async () => {
    state.page = ready({ myExcuse: { kind: "offer" } });
    await draw();
    await press(EVENT_PAGE_WORDS.ask);
    expect(screenText(tree!)).toContain(
      "Chapter · Sunday, December 6 · 6:48 PM",
    );
    await press(EVENT_PAGE_WORDS.send);
    expect(state.send).not.toHaveBeenCalled();
    await act(async () => field().props.onChangeText("  family thing  "));
    await press(EVENT_PAGE_WORDS.send);
    expect(state.send).toHaveBeenCalledWith(
      { eventId: "e1", reason: "family thing" },
      expect.anything(),
    );
  });

  it("opens the ask once from a link's excuse mark, when one can be asked", async () => {
    state.page = ready({ myExcuse: { kind: "offer" } });
    await draw(true);
    expect(field()).toBeDefined();
  });

  it("says where a sent excuse stands, with Edit and Withdraw while allowed", async () => {
    state.page = ready({
      myExcuse: {
        kind: "sent",
        status: "PENDING",
        title: EVENT_PAGE_WORDS.mine.PENDING,
        reason: "Family event out of town.",
        meta: "Sent today at 2:10 PM · Waiting on Tess Vaughn",
        detail: null,
        canEdit: true,
        canWithdraw: true,
      },
    });
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(EVENT_PAGE_WORDS.mine.PENDING);
    expect(text).toContain("Sent today at 2:10 PM · Waiting on Tess Vaughn");
    await press(EVENT_PAGE_WORDS.withdraw);
    expect(state.withdraw).toHaveBeenCalledWith(
      { eventId: "e1" },
      expect.anything(),
    );
    await press(EVENT_PAGE_WORDS.editExcuse);
    expect(field().props.value).toBe("Family event out of town.");
    await press(EVENT_PAGE_WORDS.save);
    expect(state.edit).toHaveBeenCalledWith(
      { eventId: "e1", reason: "Family event out of town." },
      expect.anything(),
    );
  });

  it("gives the organizer the live card, the excuses to decide, and People with its switch", async () => {
    state.page = ready({
      phase: "live",
      canTakeAttendance: true,
      attendanceAction: "Take attendance",
      required: false,
      live: { title: "1 of 3 here", detail: "Until 7:48 PM · 1 excused" },
      excuses: {
        rows: [
          {
            userId: "d",
            name: "Name d",
            status: "PENDING",
            meta: "Away for a family event · Sent Friday at 3:20 PM",
            decidable: true,
          },
        ],
        toDecide: 1,
      },
      people: {
        kind: "roster",
        rows: [person("a", true), person("b"), person("c", false, true)],
        count: "3 required",
      },
    });
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(EVENT_PAGE_WORDS.happeningNow);
    expect(text).toContain("1 of 3 here");
    expect(text).toContain(EVENT_PAGE_WORDS.toDecide(1));
    // Take attendance is the action bar's one white button (#7006).
    await press(EVENT_PAGE_WORDS.takeAttendance);
    expect(state.push).toHaveBeenCalledWith("/x/attendance?id=e1");
    await press(EVENT_PAGE_WORDS.approve);
    expect(state.decide).toHaveBeenCalledWith(
      { eventId: "e1", userId: "d", decision: "APPROVED" },
      expect.anything(),
    );
    expect(text).toContain("Name b");
    expect(text).toContain("Name c");
    // Not here leaves out who came and who is excused.
    const notHere = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "radio" &&
        String(node.props.accessibilityLabel ?? "").startsWith(
          EVENT_PAGE_WORDS.notHereFilter("live"),
        ),
    );
    await act(async () => notHere.props.onPress());
    const after = screenText(tree!);
    expect(after).toContain("Name b");
    expect(after).not.toContain("Name a");
    expect(after).not.toContain("Name c");
  });

  it("draws no tabs when the meeting has no posted minutes", async () => {
    state.page = ready({ phase: "past" });
    await draw();
    expect(screenText(tree!)).not.toContain("Summary");
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "tab"),
    ).toHaveLength(0);
  });

  it("puts a posted meeting's Summary under the head, led by who posted", async () => {
    state.page = ready({ phase: "past", meta: "43 of 50 came" });
    state.minutes = posted({});
    await draw();
    const text = screenText(tree!);
    expect(text).toContain(
      "Minutes posted by Elias Brandt at 10:05 PM · 43 of 50 came",
    );
    const lines = text.split("\n");
    const at = (line: string) => lines.indexOf(line);
    expect(at("Yours from this meeting")).toBeGreaterThan(-1);
    expect(at("Submit your spring housing form")).toBeGreaterThan(
      at("Yours from this meeting"),
    );
    expect(at("In short")).toBeGreaterThan(
      at("Submit your spring housing form"),
    );
    expect(text).toContain("Formal moves to Saturday, February 20.");
    expect(at("Coming up")).toBeGreaterThan(at("In short"));
    expect(text).toContain("Gift Exchange · On the calendar");
    // A tracked date opens its event; Notes isn't drawn until picked.
    await press("Saturday, December 12, Gift Exchange · On the calendar");
    expect(state.push).toHaveBeenCalledWith("/x/event?id=e9");
    expect(text).not.toContain("Decisions");
    // A Yours row opens the task it became, and one with no task doesn't.
    await press("Bring two folding tables, Overdue");
    expect(state.push).toHaveBeenCalledWith("/x/task?id=t1");
    expect(
      labelled("Submit your spring housing form, Due Thursday, December 3"),
    ).toEqual([]);
  });

  it("offers Add to Calendar on a date with no event, only to who may make one (#7008)", async () => {
    state.page = ready({ phase: "past" });
    const untracked = {
      date: "2026-12-19",
      day: "Saturday, December 19",
      text: "Winter formal",
      eventId: null,
    };
    const base = posted({});
    state.minutes = posted({
      summary: { ...base.summary, comingUp: [untracked] },
    });
    await draw();
    expect(labelled(MINUTES_PAGE_COPY.addToCalendar)).toEqual([]);
    act(() => tree?.unmount());
    state.canAddEvents = true;
    await draw();
    await press(MINUTES_PAGE_COPY.addToCalendar);
    expect(state.push).toHaveBeenCalledWith("/x/event-new?day=2026-12-19");
    // New event opens on that day, named for the date's words.
    expect(handedEventFormName("2026-12-19")).toBe("Winter formal");
    expect(handedEventFormName("2026-12-20")).toBeUndefined();
  });

  it("gives whoever may change the event Edit, which pushes its form (#7008)", async () => {
    state.page = ready({});
    await draw();
    expect(labelled(EVENT_PAGE_WORDS.edit)).toEqual([]);
    act(() => tree?.unmount());
    state.page = ready({ canEdit: true });
    await draw();
    await press(EVENT_PAGE_WORDS.edit);
    expect(state.push).toHaveBeenCalledWith("/x/event-edit?id=e1");
  });

  it("opens Notes: the first decision open, three shown, then Show all", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    await draw();
    const notes = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "tab" &&
        String(node.props.accessibilityLabel ?? "").startsWith("Notes"),
    );
    await act(async () => notes.props.onPress());
    let text = screenText(tree!);
    expect(text).toContain("Decisions");
    expect(text).toContain("Every member takes three or four nights.");
    expect(text).toContain("Passed 31 to 5");
    expect(text).not.toContain("Fifth decision");
    expect(text).toContain("Tabled");
    expect(text).toContain("Tabled from Sunday, November 22");
    await press(MINUTES_PAGE_COPY.showAll(5));
    text = screenText(tree!);
    expect(text).toContain("Fifth decision");
    // A decision opens in place.
    expect(text).not.toContain("The full text of the second.");
    await press("Formal moves, Passed, nobody against");
    expect(screenText(tree!)).toContain("The full text of the second.");
    // A part row pushes its own screen.
    await press("Transcript");
    expect(state.push).toHaveBeenCalledWith(
      "/x/minutes-part?id=e1&part=transcript",
    );
  });

  it("offers Edit minutes in the ⋯ only to whoever may edit them", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({ canEdit: false });
    await draw();
    expect(screenText(tree!)).not.toContain(MINUTES_PAGE_COPY.editMinutes);
    act(() => tree!.unmount());
    state.minutes = posted({ canEdit: true });
    await draw();
    const more = tree!.root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        String(node.props.accessibilityLabel ?? "").startsWith("More"),
    );
    expect(more.length).toBeGreaterThan(0);
    await act(async () =>
      more[0]!.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
    await press(MINUTES_PAGE_COPY.editMinutes);
    expect(state.push).toHaveBeenCalledWith("/x/minutes?id=m1");
  });

  it("says the minutes couldn't load, in place of the tabs", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = {
      status: "error",
      error: new Error("offline"),
      retrying: false,
      retry: vi.fn(),
    };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_PAGE_COPY.cantLoad);
  });

  it("gives a member no attendance button while it is on", async () => {
    state.page = ready({
      phase: "live",
      live: { title: "You are not marked here yet", detail: "Until 7:48 PM" },
    });
    await draw();
    expect(labelled(EVENT_PAGE_WORDS.takeAttendance)).toHaveLength(0);
  });

  it("gives whoever takes attendance Edit attendance after it, beside who came", async () => {
    state.page = ready({
      phase: "past",
      canTakeAttendance: true,
      attendanceAction: EVENT_PAGE_WORDS.editAttendance,
      cameLine: "9 of 11 came",
    });
    await draw();
    expect(screenText(tree!)).toContain("9 of 11 came");
    await press(EVENT_PAGE_WORDS.editAttendance);
    expect(state.push).toHaveBeenCalledWith("/x/attendance?id=e1");
  });

  it("says the event isn't available on a 404", async () => {
    state.page = { status: "gone" };
    await draw();
    expect(screenText(tree!)).toContain(EVENT_PAGE_WORDS.gone);
  });
  const pickTab = async (name: string) => {
    const tab = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "tab" &&
        String(node.props.accessibilityLabel ?? "").startsWith(name),
    );
    await act(async () => tab.props.onPress());
  };

  it("opens Tasks: open with overdue, done, not tasks, three at a time (3B3)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    await draw();
    await pickTab("Tasks");
    let text = screenText(tree!);
    expect(text).toContain("5 · 1 overdue");
    expect(text).toContain("Send the budget");
    expect(text).not.toContain("Print programs");
    expect(text).toContain("Nobody named yet · Not a task");
    await press(MINUTES_PAGE_COPY.showAll(5));
    text = screenText(tree!);
    expect(text).toContain("Print programs");
    // A row the marks give its task opens it; one without doesn't.
    await press("Send the budget, Cy · Overdue");
    expect(state.push).toHaveBeenCalledWith("/x/task?id=t3");
    expect(labelled("Book the DJ, Ada")).toEqual([]);
  });

  it("filters Tasks to Mine from the Filter button (3B3)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({});
    await draw();
    await pickTab("Tasks");
    await press("Filter");
    const mine = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "radio" &&
        String(node.props.accessibilityLabel ?? "").startsWith("Mine") &&
        typeof node.props.onPress === "function",
    );
    await act(async () => mine.props.onPress());
    let text = screenText(tree!);
    expect(text).toContain(MINUTES_PAGE_COPY.tasks.mineOnly);
    expect(text).toContain("Book the DJ");
    expect(text).not.toContain("Book the hall");
    await press(MINUTES_PAGE_COPY.showAll(7));
    text = screenText(tree!);
    expect(text).not.toContain(MINUTES_PAGE_COPY.tasks.mineOnly);
    expect(text).toContain("Book the hall");
  });

  it("opens People in place of the screen's own list (3B3)", async () => {
    state.page = ready({
      phase: "past",
      people: {
        kind: "roster",
        rows: [person("a", true)],
        count: "1 required",
      },
    });
    state.minutes = posted({});
    state.people = {
      status: "ready",
      missed: [
        { userId: "c", name: "Name c", avatarUrl: null, status: "excused" },
      ],
      came: [
        { userId: "a", name: "Name a", avatarUrl: null, status: "here" },
        { userId: "b", name: "Name b", avatarUrl: null, status: "late" },
      ],
      edit: null,
    };
    await draw();
    // The screen's own People ("1 required") moved into the tab.
    expect(screenText(tree!)).not.toContain("1 required");
    await pickTab("People");
    const lines = screenText(tree!).split("\n");
    expect(lines.indexOf(MINUTES_PAGE_COPY.people.didntCome)).toBeLessThan(
      lines.indexOf(MINUTES_PAGE_COPY.people.came),
    );
    expect(lines).toContain("Name b");
  });

  it("shows nothing about tasks until their marks are read (3B3)", async () => {
    state.page = ready({ phase: "past" });
    state.minutes = posted({ tasks: { status: "loading" } });
    await draw();
    await pickTab("Tasks");
    expect(screenText(tree!)).not.toContain("Not a task");
  });

  it("keeps the screen's own list, and no People tab, where attendance is hidden (3B3)", async () => {
    state.page = ready({
      phase: "past",
      people: { kind: "invitees", rows: [person("a")], count: "1 people" },
    });
    state.minutes = posted({});
    state.people = null;
    await draw();
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "tab" &&
          String(node.props.accessibilityLabel ?? "").startsWith("People"),
      ),
    ).toHaveLength(0);
    expect(screenText(tree!)).toContain("1 people");
  });
});
