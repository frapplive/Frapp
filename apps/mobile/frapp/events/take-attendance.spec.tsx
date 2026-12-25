import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TakeAttendancePage } from "@repo/hooks/take-attendance-page";
import {
  attendancePersonFixture as person,
  takeAttendanceReadyFixture,
} from "@repo/hooks/take-attendance-fixtures";

/**
 * Take / Edit attendance on the phone (#7006), web's `TakeAttendance`
 * (`apps/web/frapp/events/take-attendance.tsx`). What it says, and in which
 * order, is `useTakeAttendancePage`'s, specified where it lives; these pin
 * what the screen draws from it and the taps it passes on, in web's words.
 */
const state = vi.hoisted(() => ({
  page: { status: "loading" } as TakeAttendancePage,
  tap: vi.fn(),
  markAll: vi.fn(),
  setFilter: vi.fn(),
  back: vi.fn(),
  give: vi.fn(),
  pushed: [] as string[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: state.back, push: vi.fn() }),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => (route: string) => state.pushed.push(route),
}));
vi.mock("@repo/hooks/take-attendance-page", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/take-attendance-page")
  >("@repo/hooks/take-attendance-page");
  return { ...actual, useTakeAttendancePage: () => state.page };
});
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  return {
    ...names,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  };
});

import { studyMarking } from "@repo/hooks/study-marking";
import { TAKE_ATTENDANCE_WORDS } from "@repo/hooks/take-attendance-page";
import { AttendanceMarking } from "@/frapp/events/take-attendance";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { viewWord } from "@/test/view-word";
import { screenText } from "@/test/screen-text";

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;
type Person = Ready["list"]["people"][number];

/** Seven people in fraternal order, the last with no class. */
function everyone(): Person[] {
  return [
    person("Ben Carver", null, { place: 1 }),
    person("Marcus Hale", "PRESENT", { place: 2 }),
    person("Caleb Rhodes", null, { place: 3 }),
    person("Devin Okafor", null, {
      place: 4,
      line: { text: "Asked to be excused · Away", tone: "warn" },
    }),
    person("Jordan Ellis", "LATE", { place: 5 }),
    person("Dylan Frost", null, { place: 6 }),
    person("Owen Park"),
  ];
}

function ready(over: Partial<Ready> = {}): Ready {
  return takeAttendanceReadyFixture(everyone(), {
    title: TAKE_ATTENDANCE_WORDS.take,
    when: "Today, Sunday, December 6",
    setFilter: state.setFilter,
    tap: state.tap,
    markAllHere: state.markAll,
    ...over,
  });
}

describe("Take attendance on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.page = { status: "loading" };
    state.pushed = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AttendanceMarking eventId="e1" />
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
  /** The radio for one mark in one person's row. */
  const mark = (name: string, word: string) => {
    const group = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "radiogroup" &&
        node.props.accessibilityLabel === TAKE_ATTENDANCE_WORDS.markOf(name),
    );
    return group.find(
      (node) =>
        node.props.accessibilityRole === "radio" &&
        node.props.accessibilityLabel === word &&
        typeof node.props.onPress === "function",
    );
  };

  it("draws the tally, the filter and one list in order, each row led by its place", async () => {
    state.page = ready();
    await draw();
    const lines = screenText(tree!).split("\n");
    const at = (line: string) => lines.indexOf(line);
    // In the event's People tab: no head of its own.
    expect(at(TAKE_ATTENDANCE_WORDS.take)).toBe(-1);
    expect(at("1 here · 1 late · 5 not marked")).toBeGreaterThan(-1);
    expect(at("1 here · 1 late · 5 not marked")).toBeLessThan(
      at(TAKE_ATTENDANCE_WORDS.everyone),
    );
    expect(await viewWord(() => tree!).views()).toContain("Unmarked. 5");
    // One list in order, marked rows where they stand, with their places.
    const order = everyone().map((entry) => at(entry.name));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(at("2")).toBeLessThan(at("Marcus Hale"));
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "Marcus Hale, number 2",
      ).length,
    ).toBeGreaterThan(0);
    expect(lines.some((line) => line.startsWith("Show all"))).toBe(false);
  });

  it("draws no numbers in a chapter that keeps no classes", async () => {
    const people = everyone().map((entry) => ({ ...entry, place: null }));
    state.page = ready({
      list: { ...ready().list, people, numbered: false },
      shown: people,
    });
    await draw();
    expect(screenText(tree!).split("\n")).not.toContain("2");
  });

  it("picks the filter, and draws what the model shows under it", async () => {
    const shown = everyone().filter((entry) => entry.mark === null);
    state.page = ready({ filter: "not_marked", shown });
    await draw();
    const text = screenText(tree!);
    expect(text).not.toContain("Marcus Hale");
    expect(text).toContain("Owen Park");
    const filter = viewWord(() => tree!);
    await filter.pick(TAKE_ATTENDANCE_WORDS.everyone);
    expect(state.setFilter).toHaveBeenCalledWith("everyone");
    // Picked again, the one shown lets the rows marked since leave it.
    await filter.pick(TAKE_ATTENDANCE_WORDS.notMarked);
    expect(state.setFilter).toHaveBeenLastCalledWith("not_marked");
  });

  it("marks with a tap, and passes on a tap on the held one to clear it", async () => {
    state.page = ready();
    await draw();
    await act(async () => mark("Ben Carver", "Late").props.onPress());
    expect(state.tap).toHaveBeenCalledWith("Ben Carver", "LATE");
    const held = mark("Marcus Hale", "Here");
    expect(held.props.accessibilityState.checked).toBe(true);
    await act(async () => held.props.onPress());
    expect(state.tap).toHaveBeenCalledWith("Marcus Hale", "PRESENT");
  });

  it("marks everyone unmarked here", async () => {
    state.page = ready();
    await draw();
    await press(TAKE_ATTENDANCE_WORDS.markAll(5));
    expect(state.markAll).toHaveBeenCalled();
  });

  it("finds a member by their number", async () => {
    state.page = ready();
    await draw();
    const field = tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === TAKE_ATTENDANCE_WORDS.find,
    );
    await act(async () => field.props.onChangeText("4"));
    const text = screenText(tree!);
    expect(text).toContain("1 name of 7");
    expect(text).toContain("Devin Okafor");
  });

  it("finds a name across everyone, marked or not", async () => {
    state.page = ready();
    await draw();
    const field = tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === TAKE_ATTENDANCE_WORDS.find,
    );
    await act(async () => field.props.onChangeText("ar"));
    const text = screenText(tree!);
    expect(text).toContain("3 names of 7");
    expect(text).toContain("Owen Park");
    expect(text).toContain("Marcus Hale");
    expect(text).not.toContain(TAKE_ATTENDANCE_WORDS.everyone);
  });

  it("says why there is no list for someone who doesn't take attendance", async () => {
    state.page = {
      status: "closed",
      event: { id: "e1" } as Ready["event"],
      reason: "not_yours",
    };
    await draw();
    expect(screenText(tree!)).toContain(TAKE_ATTENDANCE_WORDS.closed.not_yours);
  });

  describe("at an event that counts study hours (#8758)", () => {
    const controls = pressByLabel(() => tree!);
    const NOW = new Date(2027, 0, 20, 20);
    const owes = (userId: string, done: number) => ({
      user_id: userId,
      display_name: userId,
      avatar_url: null,
      owed: {
        kind: "weekly" as const,
        minutes: 180,
        due_on: null,
        done_minutes: done,
      },
      sessions: [],
    });
    /** Two hours long; who owes only for a host who manages study hours. */
    const hosting = ({ manages = true, thisWeek = true } = {}) =>
      studyMarking(
        120,
        manages
          ? {
              week_start: "2027-01-17",
              members: [owes("Caleb Rhodes", 0), owes("Marcus Hale", 112)],
            }
          : null,
        thisWeek,
        NOW,
      );
    const people = () => [
      person("Ben Carver"),
      person("Marcus Hale", "PRESENT", { minutes: 120, length: "2 hours" }),
      person("Caleb Rhodes"),
      person("Devin Okafor", null, {
        line: { text: "Asked to be excused · Away", tone: "warn" },
      }),
    ];
    const session = (over: Partial<Ready> = {}): Ready =>
      takeAttendanceReadyFixture(people(), {
        title: TAKE_ATTENDANCE_WORDS.take,
        when: "Today, Wednesday, January 20",
        setFilter: state.setFilter,
        tap: state.tap,
        markAllHere: state.markAll,
        give: state.give,
        study: hosting(),
        ...over,
      });

    it("puts who owes hours first, with how far along they are, then everyone else", async () => {
      state.page = session();
      await draw();
      const lines = screenText(tree!).split("\n");
      const order = [
        "Owe hours this week",
        "Marcus Hale",
        "1.8 of 3 hours",
        "Caleb Rhodes",
        "0 of 3 hours",
        "Everyone else",
        "Ben Carver",
        "Devin Okafor",
      ].map((line) => lines.indexOf(line));
      expect(order.every((index) => index >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it("has no tally, no Late and no Mark all here: each mark gives hours", async () => {
      state.page = session();
      await draw();
      const text = screenText(tree!);
      expect(text).not.toContain("not marked");
      expect(text).not.toContain("Late");
      expect(controls.find(/^Mark all/)).toHaveLength(0);
      await viewWord(() => tree!).pick("Here");
      expect(state.setFilter).toHaveBeenCalledWith("here");
    });

    it("gives the whole session with one press on Here", async () => {
      state.page = session();
      await draw();
      await controls.press("Mark Ben Carver here");
      expect(state.give).toHaveBeenCalledWith("Ben Carver", 120);
    });

    it("changes how long, or takes it back, from the hours beside a name", async () => {
      state.page = session();
      await draw();
      const hours = "Marcus Hale, 2 hours. Change how long";
      expect(controls.find("Mark Marcus Hale here")).toHaveLength(0);
      await controls.press(hours);
      await controls.press("1 hour");
      expect(state.give).toHaveBeenLastCalledWith("Marcus Hale", 60);
      await controls.press(hours);
      await controls.press("Not here");
      expect(state.give).toHaveBeenLastCalledWith("Marcus Hale", null);
    });

    it("changes or clears a mark that gave no hours", async () => {
      state.page = session({
        shown: [
          person("Ben Carver", "LATE"),
          person("Devin Okafor", "EXCUSED"),
        ],
      });
      await draw();
      expect(controls.find(/^Mark .* here$/)).toHaveLength(0);
      await controls.press("Ben Carver, Late. Change how long");
      await controls.press("1 hour");
      expect(state.give).toHaveBeenLastCalledWith("Ben Carver", 60);
      await controls.press("Devin Okafor, Excused. Change how long");
      await controls.press("Not here");
      expect(state.give).toHaveBeenLastCalledWith("Devin Okafor", null);
    });

    it("opens the week from the heading, only for an event in this one", async () => {
      state.page = session();
      await draw();
      await controls.press("See the week");
      expect(state.pushed).toEqual([
        expect.stringContaining("view=study-hours"),
      ]);
      act(() => tree!.unmount());
      state.page = session({ study: hosting({ thisWeek: false }) });
      await draw();
      expect(screenText(tree!)).toContain("Owe hours that week");
      expect(controls.find("See the week")).toHaveLength(0);
    });

    it("tells a host who doesn't manage study hours nothing about who owes", async () => {
      state.page = session({ study: hosting({ manages: false }) });
      await draw();
      const text = screenText(tree!);
      expect(text).not.toContain("Owe hours");
      expect(text).not.toContain("of 3 hours");
      expect(controls.find("See the week")).toHaveLength(0);
      await controls.press("Mark Caleb Rhodes here");
      expect(state.give).toHaveBeenCalledWith("Caleb Rhodes", 120);
    });

    it("says nobody is here yet under Here", async () => {
      state.page = session({ filter: "here", shown: [] });
      await draw();
      expect(screenText(tree!)).toContain("Nobody is marked here yet.");
    });

    it("leaves someone no longer invited only Not here", async () => {
      const gone = person("Owen Park", "PRESENT", {
        minutes: 120,
        length: "2 hours",
        invited: false,
      });
      state.page = session({ shown: [gone] });
      await draw();
      await controls.press("Owen Park, 2 hours. Change how long");
      expect(controls.find("1 hour")).toHaveLength(0);
      await controls.press("Not here");
      expect(state.give).toHaveBeenCalledWith("Owen Park", null);
    });
  });
});
