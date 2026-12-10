import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TakeAttendancePage } from "@repo/hooks/take-attendance-page";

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
  useRouter: () => ({ back: state.back, push: vi.fn() }),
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

import { TAKE_ATTENDANCE_WORDS } from "@repo/hooks/take-attendance-page";
import { TakeAttendanceScreen } from "@/frapp/events/take-attendance";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;
type Person = Ready["list"]["people"][number];

const person = (
  userId: string,
  mark: Person["mark"] = null,
  over: Partial<Person> = {},
): Person => ({
  userId,
  name: userId,
  fullName: userId,
  place: null,
  avatarUrl: null,
  mark,
  line: null,
  invited: true,
  ...over,
});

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
  const people = everyone();
  const unmarked = people.filter((entry) => entry.mark === null);
  return {
    status: "ready",
    event: { id: "e1", name: "Chapter" } as Ready["event"],
    title: TAKE_ATTENDANCE_WORDS.take,
    when: "Today, Sunday, December 6",
    list: {
      people,
      numbered: true,
      notMarked: unmarked.length,
      markAllIds: unmarked.map((entry) => entry.userId),
      tally: "1 here · 1 late · 5 not marked",
      total: 7,
    },
    filter: "everyone",
    setFilter: state.setFilter,
    shown: people,
    tap: state.tap,
    markAllHere: state.markAll,
    markingAll: false,
    ...over,
  };
}

describe("Take attendance on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.page = { status: "loading" };
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <TakeAttendanceScreen eventId="e1" />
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

  it("draws the head, the tally, the filter and one list in order, each row led by its place", async () => {
    state.page = ready();
    await draw();
    const lines = screenText(tree!).split("\n");
    const at = (line: string) => lines.indexOf(line);
    expect(at(TAKE_ATTENDANCE_WORDS.take)).toBeLessThan(at("Chapter"));
    expect(at("Chapter")).toBeLessThan(at("1 here · 1 late · 5 not marked"));
    expect(at("1 here · 1 late · 5 not marked")).toBeLessThan(
      at(TAKE_ATTENDANCE_WORDS.everyone),
    );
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
    const everyoneOption = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "radio" &&
        String(node.props.accessibilityLabel ?? "").startsWith(
          TAKE_ATTENDANCE_WORDS.everyone,
        ) &&
        typeof node.props.onPress === "function",
    );
    await act(async () => everyoneOption.props.onPress());
    expect(state.setFilter).toHaveBeenCalledWith("everyone");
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

  it("goes back to the event with Done", async () => {
    state.page = ready();
    await draw();
    await press(TAKE_ATTENDANCE_WORDS.done);
    expect(state.back).toHaveBeenCalled();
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
});
