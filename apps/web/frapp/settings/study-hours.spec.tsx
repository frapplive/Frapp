import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { studyHoursAddress } from "@repo/hooks/points-tools";
import type {
  StudyCandidate,
  StudyOwed,
  StudyPersonRead,
  StudySemesterRead,
  StudySessionEntry,
  StudyWeekRead,
} from "@repo/hooks/study-hours";
import { eventWebHref, EMPTY_PLACES } from "@repo/validation";
import { goBack, inShell, spotOf } from "@/tests/in-shell";

/**
 * Settings › Points and hours › Study hours (#8758), for whoever holds
 * Manage study hours: who owes hours week by week, everyone's semester, one
 * person's hours, and the form that sets them. Only the reads and writes are
 * stood in for (`use-study-hours.ts`); the page's model runs as in the app.
 */
const state = vi.hoisted(() => ({
  permissions: [] as string[],
  hold: null as string | null,
  push: vi.fn(),
  /** Each week's read by its Sunday; a week not named has nobody. */
  weeks: {} as Record<string, unknown>,
  semesters: {} as Record<string, unknown>,
  people: {} as Record<string, unknown>,
  candidates: [] as unknown[],
  failed: false,
  refetch: vi.fn(),
  askedWeek: vi.fn(),
  askedPerson: vi.fn(),
  set: vi.fn(),
  clear: vi.fn(),
  takeOff: vi.fn(),
  dm: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push, prefetch: vi.fn(), replace: vi.fn() }),
  // As Next does: the address, whoever moved it.
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  return {
    ...actual,
    usePermissionList: () => state.permissions,
    useViewerUserId: () => "u-maya",
    useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
    // What the Settings window reads around the page.
    useCurrentUser: () => ({ data: { display_name: "Maya Kim" } }),
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    useWarmSettingsPages: () => vi.fn(),
    useMyReleaseRing: () => ({ data: undefined }),
    // The Hours tab around the row that opens it.
    useFeatureModule: () => ({
      ready: true,
      on: true,
      canManage: false,
      pending: false,
      set: vi.fn(),
    }),
    useSettingsPages: () => {
      const context = {
        permissions: state.permissions,
        platform: "web" as const,
        aiAvailable: true,
        council: false,
        isModuleEnabled: () => true,
        newSettings: true,
      };
      const pages = actual.settingsPagesFor(context);
      const list = { pages, context, still: pages };
      return {
        ...list,
        list,
        ready: true,
        failed: undefined,
        retry: vi.fn(),
        retrying: false,
      };
    },
  };
});
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { name: "Northfield" } }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
const LOADING = vi.hoisted(() => ({
  data: undefined,
  isPending: true,
  isError: false,
  isFetching: true,
}));
vi.mock("@repo/hooks/use-org-config", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOrgConfig: () => LOADING,
  usePatchOrgConfig: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/chapter-goals", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterGoals: () => LOADING,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("./who-can", () => ({
  WhoCanGroup: () => null,
  PermissionView: () => null,
}));
// A row's Message (`useMemberMessage`) reads these at their own paths.
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useBlockedUserIds: () => ({
    ids: new Set<string>(),
    status: "ready",
    isPaused: false,
    isRetrying: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGetOrCreateDm: () => ({ mutate: state.dm, isPending: false }),
}));
vi.mock("@repo/hooks/use-study-hours", async (importOriginal) => {
  const read = (data: unknown) => ({
    data: state.failed ? undefined : data,
    isError: state.failed,
    isFetching: false,
    error: new TypeError("Failed to fetch"),
    refetch: state.refetch,
  });
  const write = (mutate: (...args: never[]) => unknown) => () => ({
    mutate,
    isPending: false,
  });
  return {
    ...(await importOriginal<object>()),
    useStudyHoursWeek: (week: string, options?: { enabled?: boolean }) => {
      if (options?.enabled !== false) state.askedWeek(week);
      return read(state.weeks[week] ?? { week_start: week, members: [] });
    },
    useStudyHoursSemester: (semester: string | null) =>
      read(state.semesters[semester ?? "now"]),
    useMemberStudyHours: (userId: string, semester: string | null) => {
      state.askedPerson(userId, semester);
      return read(state.people[userId]);
    },
    useStudyCandidates: () => ({
      read: read(state.candidates),
      people: state.failed ? [] : state.candidates,
    }),
    useSetStudyHours: write(state.set),
    useClearStudyHours: write(state.clear),
    useRemoveStudySession: write(state.takeOff),
  };
});

import { BUILT_PAGE_VIEWS } from "./settings-page-views";
import { SettingsWindow } from "./settings-window";
import { StudyHoursView } from "./study-hours";

/** Wednesday, January 20, 2027, noon. Its Sundays are the 10th and the 17th. */
const NOW = new Date(2027, 0, 20, 12);
const THIS_WEEK = "2027-01-17";
const LAST_WEEK = "2027-01-10";
const at = (day: number, hour: number, minute = 0) =>
  new Date(2027, 0, day, hour, minute).toISOString();

const weekly = (minutes: number, done = 0): StudyOwed => ({
  kind: "weekly",
  minutes,
  due_on: null,
  done_minutes: done,
});
const hosted: StudySessionEntry = {
  kind: "hosted",
  id: "hosted-1",
  event_id: "event-1",
  name: "Study session",
  location: "Main library",
  starts_at: at(18, 20),
  ends_at: at(18, 21),
  minutes: 60,
  marked_by_name: "Luke Anders",
  removable: false,
};
const alone: StudySessionEntry = {
  kind: "alone",
  id: "alone-1",
  event_id: null,
  name: null,
  location: null,
  starts_at: at(19, 16, 10),
  ends_at: at(19, 17, 2),
  minutes: 52,
  marked_by_name: null,
  removable: true,
};
/** Time from before #8758 that earned points, so it stays. */
const paid: StudySessionEntry = {
  ...alone,
  id: "paid-1",
  starts_at: at(18, 9),
  ends_at: at(18, 9, 30),
  minutes: 30,
  removable: false,
};
const owes = (
  user_id: string,
  display_name: string,
  owed: StudyOwed,
  sessions: StudySessionEntry[] = [],
): StudyWeekRead["members"][number] => ({
  user_id,
  display_name,
  avatar_url: null,
  owed,
  sessions,
});

const WEEK: StudyWeekRead = {
  week_start: THIS_WEEK,
  members: [
    owes("u-dylan", "Dylan Frost", weekly(180, 112), [hosted, alone]),
    owes("u-owen", "Owen Park", weekly(180)),
    owes("u-priya", "Priya Shah", weekly(120, 150), [hosted]),
  ],
};
const DYLAN: StudyPersonRead = {
  user_id: "u-dylan",
  display_name: "Dylan Frost",
  avatar_url: null,
  can_owe: true,
  owed: weekly(180, 112),
  weeks: [
    {
      week_start: THIS_WEEK,
      minutes: 112,
      owed: weekly(180, 112),
      sessions: [alone, hosted],
    },
    { week_start: LAST_WEEK, minutes: 0, owed: weekly(180), sessions: [] },
  ],
};
const total = (
  user_id: string,
  display_name: string,
  sessions: number,
  minutes: number,
): StudySemesterRead["members"][number] => ({
  user_id,
  display_name,
  avatar_url: null,
  sessions,
  minutes,
});
const FALL = { id: "sem-fall", label: "Fall 2026" };
const candidate = (
  userId: string,
  name: string,
  over: Partial<StudyCandidate> = {},
): StudyCandidate => ({
  userId,
  name,
  avatarUrl: null,
  place: null,
  newMember: false,
  owes: null,
  ...over,
});

/** What a write's caller hears back: its answer, or a failure. */
type Heard = {
  onSuccess?: (answer?: unknown) => void;
  onError?: (error: unknown) => void;
  onSettled?: () => void;
};
const lands = (_: unknown, on: Heard) => {
  on.onSuccess?.({});
  on.onSettled?.();
};
const fails = (_: unknown, on: Heard) => {
  on.onError?.(new TypeError("Failed to fetch"));
  on.onSettled?.();
};

const user = () =>
  userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => user().click(button(name));
const choose = (name: string | RegExp) =>
  user().click(screen.getByRole("menuitem", { name }));
const menuItems = () =>
  screen.getAllByRole("menuitem").map((item) => item.textContent);
const address = () => window.location.pathname + window.location.search;
const HOURS_TAB = "/settings/chapter/points?tab=hours";
/** The Settings window at an address, and what it opens beside Settings' page. */
const inWindow = (at = studyHoursAddress()) =>
  inShell({
    at,
    draw: ({ address }) =>
      address.startsWith("/settings") ? (
        <SettingsWindow area="chapter" slug="points" />
      ) : (
        <p>At {address}</p>
      ),
  });
/** A list's rows by what each says to a screen reader. */
const rowsOf = (list: string) =>
  within(screen.getByRole("list", { name: list }))
    .getAllByRole("listitem")
    .map((row) => within(row).getAllByRole("button")[0]!)
    .map((row) => row.getAttribute("aria-label"));

// The window draws a page whose code is here at once.
beforeAll(() => BUILT_PAGE_VIEWS["points-and-hours"]!.warm().then(() => {}));
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  window.history.replaceState(null, "", studyHoursAddress());
  state.permissions = ["geofences:manage"];
  state.hold = null;
  state.failed = false;
  state.weeks = { [THIS_WEEK]: WEEK };
  state.people = { "u-dylan": DYLAN };
  state.semesters = {
    now: {
      id: null,
      label: null,
      hosted_sessions: 27,
      people: 3,
      minutes: 750,
      members: [
        total("u-priya", "Priya Shah", 9, 390),
        total("u-dylan", "Dylan Frost", 1, 60),
        total("u-owen", "Owen Park", 0, 0),
      ],
      past: [FALL],
    } satisfies StudySemesterRead,
    "sem-fall": {
      id: "sem-fall",
      label: "Fall 2026",
      hosted_sessions: 1,
      people: 1,
      minutes: 60,
      members: [total("u-luke", "Luke Anders", 1, 60)],
      past: [FALL],
    } satisfies StudySemesterRead,
  };
  state.candidates = [
    candidate("u-dylan", "Dylan Frost", {
      place: 41,
      newMember: true,
      owes: "3 hours every week",
    }),
    candidate("u-owen", "Owen Park", { place: 42, newMember: true }),
    candidate("u-priya", "Priya Shah", { place: 12 }),
  ];
  for (const mock of [state.set, state.clear, state.takeOff]) {
    mock.mockReset().mockImplementation(lands);
  }
  for (const mock of [
    state.push,
    state.refetch,
    state.askedWeek,
    state.askedPerson,
    state.dm,
    toast,
  ]) {
    mock.mockReset();
  }
});
afterEach(() => {
  vi.useRealTimers();
});

describe("for someone who doesn't manage study hours", () => {
  beforeEach(() => {
    state.permissions = ["members:view", "events:update"];
  });

  it("says the page isn't theirs, with nobody's name on it", () => {
    render(<StudyHoursView />);
    expect(
      screen.getByText("Your role can't change anything on this page."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Dylan Frost")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add people" })).toBeNull();
  });

  it("doesn't open a person the address names", () => {
    render(<StudyHoursView item="u-dylan" />);
    expect(screen.queryByText("Dylan Frost")).toBeNull();
  });

  it("asks the server for nothing it would refuse", () => {
    render(<StudyHoursView />);
    expect(state.askedWeek).not.toHaveBeenCalled();
  });
});

describe("who owes hours", () => {
  it("splits the week into Short, furthest off first, and Done, each counted", () => {
    render(<StudyHoursView />);
    expect(screen.getByRole("tab", { name: "Assigned, 3" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(rowsOf("Short")).toEqual([
      "Owen Park, Nothing yet, 0 of 3 hours",
      "Dylan Frost, Monday, and alone, 1.8 of 3 hours",
    ]);
    expect(rowsOf("Done")).toEqual(["Priya Shah, Monday, 2.5 of 2 hours"]);
    const headed = (name: string) =>
      screen.getByRole("heading", { name }).closest(".ui-section-header-frame");
    expect(headed("Short")).toHaveTextContent(/^Short2$/);
    expect(headed("Done")).toHaveTextContent(/^Done1$/);
  });

  it("puts the hours under a name they would cut in a narrow window", () => {
    inWindow();
    // jsdom lays nothing out: that the name has its room first is what is
    // checked.
    for (const name of ["Dylan Frost", "Priya Shah"]) {
      const words = screen.getByText(name).closest(".fr\\:basis-row-reads");
      expect(words).not.toBeNull();
      expect(words).not.toHaveTextContent(/of \d/);
    }
  });

  it("steps back a week and forward again, never past this one", async () => {
    state.weeks[LAST_WEEK] = {
      week_start: LAST_WEEK,
      members: [owes("u-owen", "Owen Park", weekly(180, 180), [hosted])],
    };
    render(<StudyHoursView />);
    expect(screen.getByText("This week")).toBeInTheDocument();
    expect(button("Next week")).toHaveAttribute("aria-disabled", "true");
    await press("Next week");
    expect(screen.getByText("This week")).toBeInTheDocument();

    await press("Previous week");
    expect(screen.getByText("January 10 to 16")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Short" })).toBeNull();
    expect(rowsOf("Done")).toEqual(["Owen Park, Monday, 3 of 3 hours"]);
    await press("Next week");
    expect(screen.getByText("This week")).toBeInTheDocument();
    expect(rowsOf("Short")).toHaveLength(2);
  });

  it("changes only this week's list: an earlier one is a record", async () => {
    state.weeks[LAST_WEEK] = {
      week_start: LAST_WEEK,
      members: [owes("u-owen", "Owen Park", weekly(180))],
    };
    render(<StudyHoursView />);
    await press("More for Owen Park");
    expect(menuItems()).toEqual([
      "Message",
      "Change hours",
      "Take off the list",
    ]);
    await user().keyboard("{Escape}");
    await press("Previous week");
    await press("More for Owen Park");
    expect(menuItems()).toEqual(["Message"]);
  });

  it("opens a chat with someone from their row's Message", async () => {
    state.dm.mockImplementation((_: unknown, on: Heard) =>
      on.onSuccess?.({ id: "dm-1" }),
    );
    inWindow();
    await press("More for Owen Park");
    await choose("Message");
    expect(state.dm).toHaveBeenCalledWith(
      { member_id: "u-owen" },
      expect.anything(),
    );
    const conversation = await screen.findByText(/^At .*dm-1$/);
    expect(spotOf(conversation)).toBe("side");
    // The list is where it was left, one Back from the conversation.
    await goBack();
    expect(address()).toBe(studyHoursAddress());
    expect(rowsOf("Short")).toHaveLength(2);
  });

  it("opens a person from their row, and the address goes with them", async () => {
    inWindow();
    await press(/^Dylan Frost, /);
    expect(
      screen.getByRole("heading", { name: "Dylan Frost" }),
    ).toBeInTheDocument();
    expect(address()).toBe(studyHoursAddress("u-dylan"));
    await press("Study hours");
    await waitFor(() => expect(address()).toBe(studyHoursAddress()));
    await waitFor(() => expect(rowsOf("Short")).toHaveLength(2));
  });

  it("opens each step as one the browser's Back undoes", async () => {
    inWindow(HOURS_TAB);
    await press("Study hours");
    expect(address()).toBe(studyHoursAddress());
    await press("Previous week");
    await user().click(button("Next week"));
    await press(/^Dylan Frost, /);
    expect(
      screen.getByRole("heading", { name: "Dylan Frost" }),
    ).toBeInTheDocument();

    // The browser's own Back, to the list and then to the Hours tab.
    await goBack();
    expect(address()).toBe(studyHoursAddress());
    expect(rowsOf("Short")).toHaveLength(2);
    await goBack();
    expect(address()).toBe(HOURS_TAB);
    expect(screen.getByRole("tab", { name: "Hours" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("goes back to the Hours tab from its own arrow", async () => {
    inWindow();
    await press("Hours");
    await waitFor(() => expect(address()).toBe(HOURS_TAB));
    expect(screen.queryByRole("tab", { name: /^Assigned/ })).toBeNull();
    expect(screen.getByRole("tab", { name: "Hours" })).toBeInTheDocument();
  });

  it("comes back from a person to the week it was on", async () => {
    state.weeks[LAST_WEEK] = {
      week_start: LAST_WEEK,
      members: [owes("u-dylan", "Dylan Frost", weekly(180))],
    };
    inWindow();
    await press("Previous week");
    await press(/^Dylan Frost, /);
    expect(
      screen.getByRole("heading", { name: "Dylan Frost" }),
    ).toBeInTheDocument();
    await press("Study hours");
    await waitFor(() => expect(address()).toBe(studyHoursAddress()));
    expect(screen.getByText("January 10 to 16")).toBeInTheDocument();
  });

  it("takes someone off the list, once you've said so", async () => {
    render(<StudyHoursView />);
    await press("More for Owen Park");
    await choose("Take off the list");
    const ask = screen.getByRole("dialog", {
      name: "Take Owen Park off the list?",
    });
    expect(
      within(ask).getByText("They owe no hours from this week on."),
    ).toBeInTheDocument();
    expect(state.clear).not.toHaveBeenCalled();
    await user().click(within(ask).getByRole("button", { name: "Take off" }));
    expect(state.clear).toHaveBeenCalledWith("u-owen", expect.anything());
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Owen Park owes no hours" }),
    );
  });

  it("offers Add people when nobody owes any, but not for a week that's over", async () => {
    state.weeks = {};
    render(<StudyHoursView />);
    expect(screen.getByText(EMPTY_PLACES.owedHours.line)).toBeInTheDocument();
    // The title's, and the empty list's own.
    expect(screen.getAllByRole("button", { name: "Add people" })).toHaveLength(
      2,
    );
    await user().click(
      screen.getAllByRole("button", { name: "Add people" })[1]!,
    );
    expect(
      screen.getByRole("dialog", { name: "Who owes hours" }),
    ).toBeInTheDocument();
    await user().keyboard("{Escape}");
    await press("Previous week");
    expect(
      screen.getByText("Nobody owed hours that week."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add people" })).toHaveLength(
      1,
    );
  });

  it("offers Try again when the read fails", async () => {
    state.failed = true;
    render(<StudyHoursView />);
    expect(screen.getByText("Study hours didn't load")).toBeInTheDocument();
    await press("Try again");
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });

  it("greys what writes while the chapter's writes are held", async () => {
    state.hold = "You're offline";
    render(<StudyHoursView />);
    expect(button("Add people")).toHaveAttribute("aria-disabled", "true");
    await press("Add people");
    expect(screen.queryByRole("dialog")).toBeNull();
    await press("More for Owen Park");
    for (const name of ["Change hours", "Take off the list"]) {
      expect(screen.getByRole("menuitem", { name })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
  });
});

describe("everyone's semester", () => {
  const open = async () => {
    inWindow();
    await user().click(screen.getByRole("tab", { name: /^Everyone/ }));
  };

  it("lists every total in the order the server sent them", async () => {
    await open();
    expect(
      screen.getByText("27 sessions · 3 people · 12.5 hours"),
    ).toBeInTheDocument();
    expect(rowsOf("Everyone")).toEqual([
      "Priya Shah, 9 sessions, 6.5 hours",
      "Dylan Frost, 1 session, 1 hour",
      "Owen Park, 0 sessions, 0 hours",
    ]);
  });

  it("steps to the semester before and back to this one", async () => {
    await open();
    expect(screen.getByText("This semester")).toBeInTheDocument();
    expect(button("Next semester")).toHaveAttribute("aria-disabled", "true");
    await press("Previous semester");
    expect(screen.getByText("Fall 2026")).toBeInTheDocument();
    expect(rowsOf("Everyone")).toEqual(["Luke Anders, 1 session, 1 hour"]);
    expect(button("Previous semester")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await press("Next semester");
    expect(screen.getByText("This semester")).toBeInTheDocument();
    expect(rowsOf("Everyone")).toHaveLength(3);
  });

  it("opens a person from their total", async () => {
    await open();
    await press(/^Dylan Frost, /);
    expect(screen.getByText("3 hours every week")).toBeInTheDocument();
    expect(state.askedPerson).toHaveBeenLastCalledWith("u-dylan", null);
  });

  it("opens someone in the past semester they were listed in, and comes back to it", async () => {
    // Luke studied in the fall and has left since.
    state.people = {
      "u-luke": {
        ...DYLAN,
        user_id: "u-luke",
        display_name: "Luke Anders",
        can_owe: false,
        owed: null,
      },
    };
    await open();
    await press("Previous semester");
    await press(/^Luke Anders, /);
    expect(
      screen.getByRole("heading", { name: "Luke Anders" }),
    ).toBeInTheDocument();
    expect(state.askedPerson).toHaveBeenLastCalledWith("u-luke", "sem-fall");
    expect(address()).toBe(studyHoursAddress("u-luke", "sem-fall"));
    // They can owe nothing, so there is nothing to change.
    expect(screen.queryByRole("button", { name: "Change hours" })).toBeNull();
    await press("Study hours");
    expect(await screen.findByText("Fall 2026")).toBeInTheDocument();
  });

  it("opens from a link that names someone in a past semester", async () => {
    inWindow(studyHoursAddress("u-dylan", "sem-fall"));
    expect(state.askedPerson).toHaveBeenLastCalledWith("u-dylan", "sem-fall");
    await press("Study hours");
    await waitFor(() => expect(address()).toBe(studyHoursAddress()));
    expect(screen.getByText("Fall 2026")).toBeInTheDocument();
  });
});

describe("the form", () => {
  const dialog = () => within(screen.getByRole("dialog"));
  const saving = (name: string | RegExp) =>
    dialog().getByRole("button", { name });
  const box = (name: RegExp) => dialog().getByRole("checkbox", { name });
  const hours = () => dialog().getByLabelText(/^How many /);
  const type = async (field: HTMLElement, text: string) => {
    await user().clear(field);
    await user().type(field, text);
  };
  const add = async () => {
    render(<StudyHoursView />);
    await press("Add people");
  };

  it("waits for someone to be picked, then counts them on its button", async () => {
    await add();
    expect(saving("Add people")).toHaveAttribute("aria-disabled", "true");
    await user().click(saving("Add people"));
    expect(state.set).not.toHaveBeenCalled();
    await user().click(box(/Owen Park/));
    expect(saving("Add 1 person")).not.toHaveAttribute("aria-disabled");
    await user().click(box(/Priya Shah/));
    expect(saving("Add 2 people")).toBeInTheDocument();
    await user().click(box(/Priya Shah/));
    expect(saving("Add 1 person")).toBeInTheDocument();
  });

  it("says it's private, and who already owes hours, which saving replaces", async () => {
    await add();
    expect(
      dialog().getByRole("button", { name: "Private" }),
    ).toBeInTheDocument();
    expect(box(/Dylan Frost.*3 hours every week/)).toBeInTheDocument();
  });

  it("takes part of an hour and no letters", async () => {
    await add();
    await user().click(box(/Owen Park/));
    await type(hours(), "abc");
    expect(hours()).toHaveValue("");
    expect(saving("Add 1 person")).toHaveAttribute("aria-disabled", "true");
    await type(hours(), "1.5h");
    expect(hours()).toHaveValue("1.5");
    await user().click(saving("Add 1 person"));
    expect(state.set).toHaveBeenCalledWith(
      { user_ids: ["u-owen"], minutes: 90, kind: "weekly" },
      expect.anything(),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Hours set for 1 person" }),
    );
  });

  it("asks for the day when it's once, today at the earliest", async () => {
    await add();
    await user().click(box(/Owen Park/));
    expect(dialog().queryByRole("button", { name: /^The day/ })).toBeNull();
    await user().click(dialog().getByRole("radio", { name: "Once" }));
    expect(saving("Add 1 person")).toHaveAttribute("aria-disabled", "true");
    await user().click(
      dialog().getByRole("button", { name: "The day they're due, Pick a day" }),
    );
    const day = (name: string) => screen.getByRole("gridcell", { name });
    expect(day("Tuesday, January 19")).toHaveAttribute("aria-disabled", "true");
    await user().click(day("Sunday, January 31"));
    await user().click(saving("Add 1 person"));
    expect(state.set).toHaveBeenCalledWith(
      {
        user_ids: ["u-owen"],
        minutes: 120,
        kind: "once",
        due_on: "2027-01-31",
      },
      expect.anything(),
    );
  });

  it("picks New members or Everyone in one press, and unpicks them", async () => {
    await add();
    const chip = (name: string) => dialog().getByRole("button", { name });
    await user().click(chip("New members 2"));
    expect(chip("New members 2")).toHaveAttribute("aria-pressed", "true");
    expect(chip("Everyone 3")).toHaveAttribute("aria-pressed", "false");
    expect(box(/Dylan Frost/)).toBeChecked();
    expect(box(/Owen Park/)).toBeChecked();
    expect(box(/Priya Shah/)).not.toBeChecked();
    await user().click(chip("Everyone 3"));
    expect(saving("Add 3 people")).toBeInTheDocument();
    await user().click(chip("New members 2"));
    expect(box(/Priya Shah/)).toBeChecked();
    expect(saving("Add 1 person")).toBeInTheDocument();
    await user().click(chip("Everyone 3"));
    await user().click(chip("Everyone 3"));
    expect(saving("Add people")).toBeInTheDocument();
  });

  it("finds someone by name or by number, and Enter there saves nothing", async () => {
    await add();
    const names = () =>
      dialog()
        .getAllByRole("checkbox")
        .map((person) => person.closest("div")!.textContent);
    await user().click(box(/Priya Shah/));
    const find = dialog().getByRole("searchbox", {
      name: "Find a name or number",
    });
    await type(find, "ow");
    expect(names()).toEqual([expect.stringContaining("Owen Park")]);
    await type(find, "41{Enter}");
    expect(names()).toEqual([expect.stringContaining("Dylan Frost")]);
    // Who was picked before the search is still picked.
    expect(saving("Add 1 person")).toBeInTheDocument();
    expect(state.set).not.toHaveBeenCalled();
    await type(find, "zz");
    expect(
      dialog().getByText("No one by that name or number."),
    ).toBeInTheDocument();
  });

  it("opens Change hours on what that person owes, with nobody to pick", async () => {
    render(<StudyHoursView />);
    await press("More for Owen Park");
    await choose("Change hours");
    expect(
      screen.getByRole("dialog", { name: "Change hours" }),
    ).toBeInTheDocument();
    expect(dialog().getByText("Owen Park")).toBeInTheDocument();
    expect(dialog().queryByRole("searchbox")).toBeNull();
    expect(dialog().queryByRole("checkbox")).toBeNull();
    expect(hours()).toHaveValue("3");
    expect(dialog().getByRole("radio", { name: "Every week" })).toBeChecked();
    await type(hours(), "4{Enter}");
    expect(state.set).toHaveBeenCalledWith(
      { user_ids: ["u-owen"], minutes: 240, kind: "weekly" },
      expect.anything(),
    );
  });

  it("stays open with what was typed when the save fails, and says why", async () => {
    state.set.mockImplementation(fails);
    await add();
    await user().click(box(/Owen Park/));
    await type(hours(), "5");
    await user().click(saving("Add 1 person"));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: "Those hours weren't saved. No connection.",
      }),
    );
    expect(hours()).toHaveValue("5");
    expect(box(/Owen Park/)).toBeChecked();
  });

  it("asks before Escape throws away who was picked", async () => {
    await add();
    await user().click(box(/Owen Park/));
    await user().keyboard("{Escape}");
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});

describe("one person", () => {
  it("shows what they owe and each week against it, newest first", () => {
    render(<StudyHoursView item="u-dylan" />);
    expect(
      screen.getByRole("heading", { name: "Dylan Frost" }),
    ).toBeInTheDocument();
    expect(screen.getByText("3 hours every week")).toBeInTheDocument();
    const weeks = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.closest("section")?.textContent)
      .filter(Boolean);
    expect(weeks[0]).toMatch(/^This week1\.8 of 3 hours/);
    expect(weeks[1]).toBe("January 10 to 160 of 3 hoursNothing yet");
    const list = within(screen.getByRole("list", { name: "This week" }));
    expect(
      list.getByText("Tuesday, January 19 · 4:10 – 5:02 PM"),
    ).toBeInTheDocument();
    expect(
      list.getByText("Monday, January 18 · Marked by Luke Anders"),
    ).toBeInTheDocument();
  });

  it("takes time they studied alone off, once you've said so", async () => {
    render(<StudyHoursView item="u-dylan" />);
    await press("More for On their own");
    await choose("Take off these 52 minutes");
    expect(state.takeOff).not.toHaveBeenCalled();
    const ask = screen.getByRole("dialog", {
      name: "Take off these 52 minutes?",
    });
    await user().click(within(ask).getByRole("button", { name: "Take off" }));
    expect(state.takeOff).toHaveBeenCalledWith("alone-1", expect.anything());
  });

  it("offers nothing on time that earned points under the old timer", () => {
    state.people = {
      "u-dylan": {
        ...DYLAN,
        weeks: [{ ...DYLAN.weeks[0]!, sessions: [paid] }],
      },
    };
    render(<StudyHoursView item="u-dylan" />);
    expect(screen.getByText("On their own")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
  });

  it("opens the event from time a host marked, which isn't theirs to take off", async () => {
    render(<StudyHoursView item="u-dylan" />);
    await press("More for Main library");
    expect(menuItems()).toEqual(["Open the event"]);
    await choose("Open the event");
    expect(state.push).toHaveBeenCalledWith(eventWebHref("event-1"));
  });

  it("sets hours for someone who owes none", async () => {
    state.people = { "u-dylan": { ...DYLAN, owed: null, weeks: [] } };
    render(<StudyHoursView item="u-dylan" />);
    expect(screen.getByText("Owes no hours")).toBeInTheDocument();
    expect(
      screen.getByText("No study hours this semester."),
    ).toBeInTheDocument();
    await press("Change hours");
    await user().click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }),
    );
    expect(state.set).toHaveBeenCalledWith(
      { user_ids: ["u-dylan"], minutes: 120, kind: "weekly" },
      expect.anything(),
    );
  });

  it("offers Try again when their hours don't load", async () => {
    state.failed = true;
    render(<StudyHoursView item="u-dylan" />);
    await press("Try again");
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });
});
