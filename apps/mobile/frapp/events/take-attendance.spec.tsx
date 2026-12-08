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
type Person = Ready["groups"]["marked"][number];

const person = (
  userId: string,
  mark: Person["mark"] = null,
  over: Partial<Person> = {},
): Person => ({
  userId,
  name: userId,
  fullName: userId,
  avatarUrl: null,
  mark,
  line: null,
  invited: true,
  ...over,
});

function ready(over: Partial<Ready> = {}): Ready {
  const notMarked = [
    person("Ben Carver"),
    person("Caleb Rhodes"),
    person("Devin Okafor", null, {
      line: { text: "Asked to be excused · Away", tone: "warn" },
    }),
    person("Dylan Frost"),
    person("Owen Park"),
  ];
  const marked = [person("Marcus Hale", "PRESENT"), person("Jordan Ellis", "LATE")];
  return {
    status: "ready",
    event: { id: "e1", name: "Chapter" } as Ready["event"],
    title: TAKE_ATTENDANCE_WORDS.take,
    when: "Today, Sunday, December 6",
    groups: {
      notMarked,
      marked,
      markAllIds: notMarked.map((entry) => entry.userId),
      tally: "1 here · 1 late · 5 not marked",
      total: 7,
      order: [...notMarked, ...marked].map((entry) => entry.userId),
    },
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

  it("draws the head, the tally and the groups in web's order", async () => {
    state.page = ready();
    await draw();
    const lines = screenText(tree!).split("\n");
    const at = (line: string) => lines.indexOf(line);
    expect(at(TAKE_ATTENDANCE_WORDS.take)).toBeLessThan(at("Chapter"));
    expect(at("Chapter")).toBeLessThan(at("1 here · 1 late · 5 not marked"));
    expect(at(TAKE_ATTENDANCE_WORDS.notMarked)).toBeLessThan(
      at(TAKE_ATTENDANCE_WORDS.marked),
    );
    // The first four, then Show all 5.
    expect(lines).not.toContain("Owen Park");
    expect(labelled(TAKE_ATTENDANCE_WORDS.showAll(5))).toHaveLength(1);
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

  it("finds a name across both groups", async () => {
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
    expect(text).not.toContain(TAKE_ATTENDANCE_WORDS.notMarked);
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
