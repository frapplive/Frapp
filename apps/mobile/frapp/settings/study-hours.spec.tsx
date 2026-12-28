import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import type { StudyCandidate } from "@repo/hooks/study-hours";

/**
 * Settings › Points and hours › Study hours on the phone (#8758), for whoever
 * manages study hours: the week, the semester, one person, and the sheet
 * that sets what people owe. The reads and writes are stood in for;
 * everything between them and the screen runs.
 */
const state = vi.hoisted(() => ({
  permissions: ["geofences:manage"] as string[],
  week: (() => undefined) as (week: string) => unknown,
  semester: (() => undefined) as (semester: string | null) => unknown,
  person: undefined as unknown,
  askedPerson: vi.fn(),
  failed: false,
  refetch: vi.fn(),
  candidates: undefined as StudyCandidate[] | undefined,
  set: vi.fn(),
  clear: vi.fn(),
  takeOff: vi.fn(),
  message: vi.fn(),
  blocked: [] as string[],
  hold: null as string | null,
  pushed: [] as string[],
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => (route: string) => state.pushed.push(route),
}));
vi.mock("@/frapp/directory/message-member", () => ({
  useMessageMember: () => ({
    blockList: [],
    canMessage: (userId: string) => !state.blocked.includes(userId),
    message: state.message,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAccent: () => null,
  usePermissionList: () => state.permissions,
  useViewerUserId: () => "me",
  useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
}));
vi.mock("@repo/hooks/use-study-hours", async (importOriginal) => {
  const read = (data: unknown) => ({
    data,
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
    useStudyHoursWeek: (week: string, options?: { enabled?: boolean }) =>
      read(options?.enabled === false ? undefined : state.week(week)),
    useStudyHoursSemester: (
      semester: string | null,
      options?: { enabled?: boolean },
    ) =>
      read(options?.enabled === false ? undefined : state.semester(semester)),
    useMemberStudyHours: (userId: string, semester: string | null) => {
      state.askedPerson(userId, semester);
      return read(state.person);
    },
    useStudyCandidates: () => ({
      read: read(state.candidates),
      people: state.candidates ?? [],
    }),
    useSetStudyHours: write(state.set),
    useClearStudyHours: write(state.clear),
    useRemoveStudySession: write(state.takeOff),
  };
});

import { StudyHoursScreen } from "@/frapp/settings/study-hours";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { viewWord } from "@/test/view-word";

/** Wednesday, January 20, 2027. This week began on Sunday the 17th. */
const NOW = new Date(2027, 0, 20, 12);
const THIS_WEEK = "2027-01-17";
const at = (day: number, hour: number, minute = 0) =>
  new Date(2027, 0, day, hour, minute).toISOString();

const weekly = (minutes: number, done: number) => ({
  kind: "weekly" as const,
  minutes,
  due_on: null,
  done_minutes: done,
});
const once = (minutes: number, done: number, due: string) => ({
  kind: "once" as const,
  minutes,
  due_on: due,
  done_minutes: done,
});
const alone = (day: number, minutes = 52) => ({
  kind: "alone",
  id: `alone-${day}`,
  event_id: null,
  name: null,
  location: null,
  starts_at: at(day, 16, 10),
  ends_at: at(day, 17, 2),
  minutes,
  marked_by_name: null,
  removable: true,
});
const hosted = (day: number, minutes = 60) => ({
  kind: "hosted",
  id: `hosted-${day}`,
  event_id: `event-${day}`,
  name: "Study session",
  location: "Main library",
  starts_at: at(day, 20),
  ends_at: at(day, 21),
  minutes,
  marked_by_name: "Luke Anders",
  removable: false,
});
const member = (
  id: string,
  name: string,
  owed: ReturnType<typeof weekly> | ReturnType<typeof once>,
  sessions: unknown[] = [],
) => ({
  user_id: id,
  display_name: name,
  avatar_url: null,
  owed,
  sessions,
});
const CALEB = member("u-caleb", "Caleb Rhodes", weekly(180, 112), [
  hosted(18),
  alone(19),
]);
const DEVIN = member("u-devin", "Devin Okafor", weekly(180, 0));
const MARCUS = member("u-marcus", "Marcus Hale", weekly(120, 120), [
  hosted(18, 120),
]);
const JORDAN = member("u-jordan", "Jordan Ellis", once(360, 60, "2027-01-31"));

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

describe("Study hours, for whoever manages them", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press, longPress } = pressByLabel(() => tree!);
  const draw = async (item?: string, semester?: string) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <StudyHoursScreen item={item} semester={semester} />
        </FrappUi>,
      );
    });
  };
  const said = () => screenText(tree!);
  const lines = () => said().split("\n");
  const inOrder = (...words: string[]) => {
    const places = words.map((word) => lines().indexOf(word));
    expect(
      places.every((place) => place >= 0),
      words.filter((_, index) => places[index]! < 0).join(", "),
    ).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  };
  const menu = () =>
    tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityRole === "menuitem" &&
          (node.type as unknown) === "Pressable",
      )
      .map((node) => node.props.accessibilityLabel as string);
  const disabled = (label: string | RegExp) =>
    find(label)[0]!.props.accessibilityState?.disabled === true;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.clearAllMocks();
    state.permissions = ["geofences:manage"];
    state.week = (week) => ({
      week_start: week,
      members: [CALEB, DEVIN, JORDAN, MARCUS],
    });
    state.semester = () => undefined;
    state.person = undefined;
    state.failed = false;
    state.candidates = [
      candidate("u-caleb", "Caleb Rhodes", {
        place: 3,
        newMember: true,
        owes: "3 hours every week",
      }),
      candidate("u-devin", "Devin Okafor", { place: 4, newMember: true }),
      candidate("u-marcus", "Marcus Hale", { place: 1 }),
    ];
    state.blocked = [];
    state.hold = null;
    state.pushed = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  it("isn't shown to a role that can't manage study hours", async () => {
    state.permissions = ["events:view", "members:view"];
    await draw();
    expect(said()).not.toContain("Caleb Rhodes");
    expect(find("Add people")).toHaveLength(0);
    act(() => tree!.unmount());
    state.person = { display_name: "Caleb Rhodes", owed: null, weeks: [] };
    await draw("u-caleb");
    expect(said()).not.toContain("Caleb Rhodes");
  });

  describe("who owes hours this week", () => {
    it("splits who is short, furthest off first, from who is done", async () => {
      await draw();
      inOrder(
        "This week",
        "Short",
        "Devin Okafor",
        "Nothing yet",
        "Jordan Ellis",
        "By Sunday, January 31",
        "Caleb Rhodes",
        "Monday, and alone",
        "Done",
        "Marcus Hale",
      );
      expect(
        find("Caleb Rhodes, Monday, and alone, 1.8 of 3 hours"),
      ).not.toHaveLength(0);
    });

    it("draws a chapter of 50 owing, every one of them, and counts them", async () => {
      const chapter = Array.from({ length: 50 }, (_, index) =>
        member(
          `u-${index}`,
          `Member ${index + 1}`,
          weekly(180, index < 30 ? index * 5 : 180),
        ),
      );
      state.week = (week) => ({ week_start: week, members: chapter });
      await draw();
      const shown = lines();
      for (const { display_name } of chapter)
        expect(shown, display_name).toContain(display_name);
      expect(await viewWord(() => tree!).views()).toContain("Assigned. 50");
    });

    it("opens a person from their row", async () => {
      await draw();
      await press(/^Devin Okafor, Nothing yet/);
      expect(state.pushed).toEqual([
        expect.stringMatching(/view=study-hours.*item=u-devin/),
      ]);
    });

    it("offers Message, Change hours, then Take off the list after a line", async () => {
      await draw();
      await press("More for Caleb Rhodes");
      expect(menu()).toEqual(["Message", "Change hours", "Take off the list"]);
      await press("Message");
      expect(state.message).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "u-caleb", name: "Caleb Rhodes" }),
      );
      // The same rows from a press held on the row; none to someone who
      // can't be messaged.
      state.blocked = ["u-devin"];
      act(() => tree!.unmount());
      await draw();
      await longPress(/^Devin Okafor, Nothing yet/);
      expect(menu()).toEqual(["Change hours", "Take off the list"]);
    });

    it("takes someone off only after asking", async () => {
      await draw();
      await press("More for Caleb Rhodes");
      await press("Take off the list");
      expect(said()).toContain("Take Caleb Rhodes off the list?");
      expect(state.clear).not.toHaveBeenCalled();
      await press("Take off");
      expect(state.clear).toHaveBeenCalledWith("u-caleb", expect.anything());
    });

    it("says why someone stayed on the list", async () => {
      state.clear.mockImplementation(
        (_: string, { onError }: { onError: (error: unknown) => void }) =>
          onError(new TypeError("Failed to fetch")),
      );
      await draw();
      await press("More for Caleb Rhodes");
      await press("Take off the list");
      await press("Take off");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Caleb Rhodes is still on the list."),
        }),
      );
    });

    it("steps back to an earlier week, which is only read", async () => {
      const asked: string[] = [];
      state.week = (week) => {
        asked.push(week);
        return { week_start: week, members: [CALEB] };
      };
      await draw();
      expect(disabled("Next week")).toBe(true);
      await press("Previous week");
      expect(asked.at(-1)).toBe("2027-01-10");
      expect(said()).toContain("January 10 to 16");
      await press("More for Caleb Rhodes");
      expect(menu()).toEqual(["Message"]);
      expect(disabled("Next week")).toBe(false);
      await press("Next week");
      expect(asked.at(-1)).toBe(THIS_WEEK);
      expect(said()).toContain("This week");
    });

    it("greys what changes the list while it can't be sent", async () => {
      state.hold = "You're offline";
      await draw();
      expect(disabled("Add people")).toBe(true);
      await press("More for Caleb Rhodes");
      expect(disabled("Change hours")).toBe(true);
      expect(disabled("Take off the list")).toBe(true);
    });

    it("says nobody owes hours, with Add people; an earlier week offers none", async () => {
      state.week = (week) => ({ week_start: week, members: [] });
      await draw();
      expect(said()).toContain(EMPTY_PLACES.owedHours.line);
      expect(lines()).not.toContain("Short");
      const adds = () => lines().filter((line) => line === "Add people");
      // The bar's, and the one under the line.
      expect(adds()).toHaveLength(2);
      await press("Previous week");
      expect(said()).toContain("Nobody owed hours that week.");
      // Only the bar's is left.
      expect(adds()).toHaveLength(1);
    });

    it("greys both of an empty week's Add people while it can't be sent", async () => {
      state.hold = "You're offline";
      state.week = (week) => ({ week_start: week, members: [] });
      await draw();
      const both = find("Add people");
      expect(both.length).toBeGreaterThan(1);
      expect(
        both.map((node) => node.props.accessibilityState?.disabled),
      ).toEqual(both.map(() => true));
    });

    it("says it is loading, and a read that failed with a way to try again", async () => {
      state.week = () => undefined;
      await draw();
      expect(said()).not.toContain(EMPTY_PLACES.owedHours.line);
      act(() => tree!.unmount());
      state.failed = true;
      await draw();
      expect(said()).toContain("Study hours didn't load");
      await press("Try again");
      expect(state.refetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("everyone's semester", () => {
    const FALL = {
      id: "fall",
      label: "Fall 2026",
      hosted_sessions: 27,
      people: 41,
      minutes: 29160,
      members: [
        {
          user_id: "u-marcus",
          display_name: "Marcus Hale",
          avatar_url: null,
          sessions: 1,
          minutes: 60,
        },
      ],
      past: [{ id: "fall", label: "Fall 2026" }],
    };
    const NOW_RUNNING = {
      ...FALL,
      id: null,
      label: null,
      hosted_sessions: 2,
      people: 1,
      minutes: 750,
      members: [
        {
          user_id: "u-caleb",
          display_name: "Caleb Rhodes",
          avatar_url: null,
          sessions: 9,
          minutes: 750,
        },
      ],
    };
    beforeEach(() => {
      state.semester = (semester) => (semester === "fall" ? FALL : NOW_RUNNING);
    });

    it("says the totals, then each person's sessions and hours", async () => {
      await draw();
      await viewWord(() => tree!).pick("Everyone");
      expect(said()).toContain("This semester");
      expect(said()).toContain("2 sessions · 1 person · 12.5 hours");
      await press("Caleb Rhodes, 9 sessions, 12.5 hours");
      expect(state.pushed).toEqual([
        expect.stringMatching(/item=u-caleb(?!.*semester=)/),
      ]);
    });

    it("opens someone from a past semester in it", async () => {
      await draw();
      await viewWord(() => tree!).pick("Everyone");
      await press("Previous semester");
      await press("Marcus Hale, 1 session, 1 hour");
      expect(state.pushed).toEqual([
        expect.stringMatching(/item=u-marcus.*semester=fall/),
      ]);
    });

    it("steps back a semester and forward to the one running now", async () => {
      await draw();
      await viewWord(() => tree!).pick("Everyone");
      expect(disabled("Next semester")).toBe(true);
      await press("Previous semester");
      expect(said()).toContain("Fall 2026");
      expect(said()).toContain("27 sessions · 41 people · 486 hours");
      expect(disabled("Previous semester")).toBe(true);
      await press("Next semester");
      expect(said()).toContain("This semester");
    });
  });

  describe("one person", () => {
    beforeEach(() => {
      state.person = {
        user_id: "u-caleb",
        display_name: "Caleb Rhodes",
        avatar_url: null,
        can_owe: true,
        owed: weekly(180, 112),
        weeks: [
          {
            week_start: THIS_WEEK,
            minutes: 112,
            owed: weekly(180, 112),
            sessions: [alone(19), hosted(18)],
          },
          {
            week_start: "2027-01-10",
            minutes: 60,
            owed: null,
            sessions: [hosted(14)],
          },
        ],
      };
    });

    it("shows what they owe and each week, newest first", async () => {
      await draw("u-caleb");
      inOrder(
        "Caleb Rhodes",
        "3 hours every week",
        "This week",
        "On their own",
        "Main library",
        "Monday · By Luke Anders",
        "January 10 to 16",
      );
      expect(said()).toMatch(/Tuesday · 4:10 – 5:02\sPM/);
    });

    it("takes their solo time off only after asking, and never a host's mark", async () => {
      await draw("u-caleb");
      await press("More for On their own");
      expect(menu()).toEqual(["Take off these 52 minutes"]);
      await press("Take off these 52 minutes");
      expect(state.takeOff).not.toHaveBeenCalled();
      await press("Take off");
      expect(state.takeOff).toHaveBeenCalledWith("alone-19", expect.anything());
      act(() => tree!.unmount());
      await draw("u-caleb");
      await press("More for Main library");
      expect(menu()).toEqual(["Open the event"]);
      await press("Open the event");
      expect(state.pushed).toEqual([expect.stringContaining("event-18")]);
    });

    it("changes what they owe from a sheet already filled in", async () => {
      await draw("u-caleb");
      await press("Change hours");
      expect(hours()).toBe("3");
      expect(find("Every week").length).toBeGreaterThan(0);
      await type("4.5");
      await press("Save");
      expect(state.set).toHaveBeenCalledWith(
        { user_ids: ["u-caleb"], minutes: 270, kind: "weekly" },
        expect.anything(),
      );
    });

    it("says they owe nothing and have none this semester", async () => {
      state.person = {
        user_id: "u-caleb",
        display_name: "Caleb Rhodes",
        avatar_url: null,
        can_owe: true,
        owed: null,
        weeks: [],
      };
      await draw("u-caleb");
      expect(said()).toContain("Owes no hours");
      expect(said()).toContain("No study hours this semester.");
      expect(find("Change hours").length).toBeGreaterThan(0);
    });

    it("shows a past semester of someone who has left, with nothing to change", async () => {
      state.person = {
        user_id: "u-marcus",
        display_name: "Marcus Hale",
        avatar_url: null,
        can_owe: false,
        owed: null,
        weeks: [
          {
            week_start: "2026-11-08",
            minutes: 30,
            owed: null,
            sessions: [{ ...alone(19, 30), removable: false }],
          },
        ],
      };
      await draw("u-marcus", "fall");
      expect(state.askedPerson).toHaveBeenLastCalledWith("u-marcus", "fall");
      expect(find("Change hours")).toHaveLength(0);
      // Time that earned points under the old timer stays.
      expect(said()).toContain("On their own");
      expect(find("More for On their own")).toHaveLength(0);
    });

    it("says a read that failed", async () => {
      state.person = undefined;
      state.failed = true;
      await draw("u-caleb");
      expect(said()).toContain("Study hours didn't load");
    });
  });

  const box = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        String(node.props.accessibilityLabel).startsWith("How many"),
    );
  const hours = () => box().props.value as string;
  const type = (next: string) =>
    act(async () => box().props.onChangeText(next));

  describe("adding people", () => {
    const person = (name: string) =>
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityRole === "checkbox" &&
          String(node.props.accessibilityLabel).startsWith(name),
      );
    const pick = (name: string) =>
      act(async () => person(name).props.onPress());
    const open = async () => {
      await draw();
      await press("Add people");
    };
    /** The sheet's own button is the last by its name: the page has a plus. */
    const grey = (label: string) =>
      find(label).at(-1)!.props.accessibilityState.disabled as boolean;

    it("stays grey until someone, an amount and, for Once, a day are picked", async () => {
      await open();
      expect(said()).toContain("Who owes hours");
      expect(said()).toContain("Private");
      expect(grey("Add people")).toBe(true);
      await pick("Devin Okafor");
      expect(grey("Add 1 person")).toBe(false);
      await type("");
      expect(grey("Add 1 person")).toBe(true);
      await type("6");
      await press("Once");
      expect(grey("Add 1 person")).toBe(true);
      await act(async () =>
        tree!.root
          .findAll(
            (node) =>
              node.props.label === "The day they're due" &&
              typeof node.props.onChange === "function",
          )[0]!
          .props.onChange("2027-01-31"),
      );
      await press("Add 1 person");
      expect(state.set).toHaveBeenCalledWith(
        {
          user_ids: ["u-devin"],
          minutes: 360,
          kind: "once",
          due_on: "2027-01-31",
        },
        expect.anything(),
      );
    });

    it("keeps part hours, typed with a point or a comma", async () => {
      await open();
      await pick("Devin Okafor");
      await type("1.5");
      expect(hours()).toBe("1.5");
      await type("2,5");
      expect(hours()).toBe("2.5");
      await press("Add 1 person");
      expect(state.set).toHaveBeenCalledWith(
        { user_ids: ["u-devin"], minutes: 150, kind: "weekly" },
        expect.anything(),
      );
    });

    it("picks a whole group at once, and says who owes hours already", async () => {
      await open();
      expect(said()).toContain("3 hours every week");
      await press(/^New members 2/);
      expect(person("Caleb Rhodes").props.accessibilityState.checked).toBe(
        true,
      );
      expect(person("Marcus Hale").props.accessibilityState.checked).toBe(
        false,
      );
      expect(find("Add 2 people").length).toBeGreaterThan(0);
      await press(/^Everyone 3/);
      expect(find("Add 3 people").length).toBeGreaterThan(0);
    });

    it("says a list of people that failed, with a way to try again", async () => {
      state.candidates = undefined;
      state.failed = true;
      await open();
      expect(said()).toContain("Couldn't load your chapter's members.");
      expect(grey("Add people")).toBe(true);
      await press("Try again");
      expect(state.refetch).toHaveBeenCalled();
    });

    it("finds someone by name or by number", async () => {
      await open();
      const search = tree!.root.find(
        (node) =>
          (node.type as unknown) === "TextInput" &&
          node.props.placeholder === "Find a name or number",
      );
      const people = () =>
        tree!.root
          .findAll(
            (node) =>
              (node.type as unknown) === "Pressable" &&
              node.props.accessibilityRole === "checkbox",
          )
          .map((node) => node.props.accessibilityLabel);
      await act(async () => search.props.onChangeText("dev"));
      expect(people()).toEqual(["Devin Okafor"]);
      await act(async () => search.props.onChangeText("1"));
      expect(people()).toEqual(["Marcus Hale"]);
      await act(async () => search.props.onChangeText("zzz"));
      expect(said()).toContain("No one by that name or number.");
    });

    it("keeps the sheet and what was picked when it couldn't be saved", async () => {
      state.set.mockImplementation(
        (_: unknown, { onError }: { onError: (error: unknown) => void }) =>
          onError(new TypeError("Failed to fetch")),
      );
      await open();
      await pick("Devin Okafor");
      await press("Add 1 person");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Those hours weren't saved."),
        }),
      );
      expect(find("Add 1 person").length).toBeGreaterThan(0);
    });
  });
});
