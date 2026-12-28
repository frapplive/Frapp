import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import { useRouter } from "expo-router";
import type { SemesterArchive as Archive } from "@repo/hooks/use-semesters";

const state = vi.hoisted(() => ({
  data: undefined as Archive[] | undefined,
  isError: false,
  fetchStatus: "idle" as "idle" | "fetching" | "paused",
  refetch: vi.fn(),
  rollover: vi.fn(),
  hold: null as string | null,
  permissions: [] as string[],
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
// The draft rule reads these at their own paths, past the barrel.
vi.mock("@repo/hooks/use-semesters", async () =>
  (await import("@repo/hooks/semester-fixtures")).semestersModuleMock(state),
);
vi.mock("@repo/hooks/use-chapters", () => ({
  useCurrentChapter: () => ({
    data: { org_archetype: "ifc", vocabulary: {} },
  }),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const draft = await vi.importActual<
    typeof import("@repo/hooks/semester-draft")
  >("@repo/hooks/semester-draft");
  const errors = await vi.importActual<typeof import("@repo/hooks/error-copy")>(
    "@repo/hooks/error-copy",
  );
  const semesters = await import("@repo/hooks/use-semesters");
  return {
    ...draft,
    errorCopy: errors.errorCopy,
    useSemesterRollover: semesters.useSemesterRollover,
    usePermissionList: () => state.permissions,
    useChapterAccent: () => null,
    useChatOnly: () => false,
  };
});

import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import {
  FALL_2025 as FALL,
  SEMESTER_OFFICER as OFFICER,
  SPRING_2026 as SPRING,
} from "@repo/hooks/semester-fixtures";
import { SemesterPageScreen } from "@/frapp/settings/semester-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Settings › Semester on the phone (3F4, #7446; R15Settings). */
describe("the phone's Semester settings", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    dropAllKeptDrafts();
    state.data = [FALL, SPRING];
    state.isError = false;
    state.fetchStatus = "idle";
    state.hold = null;
    state.permissions = OFFICER;
    state.rollover.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (view?: "new-semester") => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <SemesterPageScreen view={view} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const said = () => screenText(tree!);
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const pressable = (label: string) =>
    pressables().find((each) => {
      const name = each.props.accessibilityLabel as string | undefined;
      return name === label || name?.startsWith(`${label}, `);
    });
  const press = async (label: string) => {
    const node = pressable(label);
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  const type = async (words: string) => {
    const field = tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Name of the semester ending" &&
        typeof node.props.onChangeText === "function",
    );
    await act(async () => field.props.onChangeText(words));
  };
  const nameValue = () =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Name of the semester ending" &&
        typeof node.props.onChangeText === "function",
    ).props.value as string;
  const promoteSwitch = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.props.onValueChange === "function" &&
        /full member/.test(String(node.props.accessibilityLabel)),
    )[0];

  it("draws web's rows in web's order, newest archive first", async () => {
    await draw();
    const text = said();
    const order = [
      "This semester",
      "Since Sunday, May 10",
      "Archived semesters",
      "Spring 2026",
      "Fall 2025",
      // In the bar, at the foot.
      "New semester",
    ].map((word) => text.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("draws the archive in its loaded shape while it loads", async () => {
    state.data = undefined;
    state.fetchStatus = "fetching";
    await draw();
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === "Loading archives",
      ).length,
    ).toBeGreaterThan(0);
  });

  it("says a failed read, and tries again", async () => {
    state.data = undefined;
    state.isError = true;
    await draw();
    expect(said()).toContain("Couldn't load past semesters");
    await press("Try again");
    expect(state.refetch).toHaveBeenCalled();
  });

  it("says when no semester has ended yet", async () => {
    state.data = [];
    await draw();
    expect(said()).toContain("Since the chapter joined");
    expect(said()).toContain(EMPTY_PLACES.records.line);
  });

  it("offers New semester only to who can start one", async () => {
    state.permissions = ["members:view"];
    await draw();
    expect(said()).not.toContain("New semester");
    await act(async () => tree!.unmount());
    await draw("new-semester");
    expect(said()).toContain("Archived semesters");
  });

  it("opens Start a new semester as its own screen", async () => {
    await draw();
    await press("New semester");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=semester&view=new-semester",
    );
  });

  it("keeps the draft when the screen goes, and the bar opens it", async () => {
    await draw("new-semester");
    await type("Fall 2026");
    await act(async () => tree!.unmount());
    await draw();
    expect(said()).not.toContain("New semester");
    await press("Open draft");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=semester&view=new-semester",
    );
    await act(async () => tree!.unmount());
    await draw("new-semester");
    expect(nameValue()).toBe("Fall 2026");
  });

  it("starts the semester after asking, then clears the draft and goes back", async () => {
    await draw("new-semester");
    await type("Fall 2026");
    await act(async () => promoteSwitch()!.props.onValueChange(true));
    await press("Start");
    expect(said()).toContain("End Fall 2026 and start a new semester?");
    const buttons = pressables().filter(
      (node) => node.props.accessibilityLabel === "Start new semester",
    );
    await act(async () => buttons[buttons.length - 1]!.props.onPress());
    expect(state.rollover).toHaveBeenCalledWith(
      expect.objectContaining({
        label: "Fall 2026",
        start_date: "2026-05-10",
        promote_new_members: true,
      }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "New semester started. Fall 2026 is archived, and every New Member is now a full member.",
      }),
    );
    // Opened by a link, with nothing under it: the page takes its place.
    expect(router.replace).toHaveBeenCalledWith("/settings-page?page=semester");
    expect(nameValue()).toBe("");
  });

  it("stays put when the officer went back while the start was out", async () => {
    let land!: (value: unknown) => void;
    state.rollover.mockReturnValue(
      new Promise((resolve) => {
        land = resolve;
      }),
    );
    await draw("new-semester");
    await type("Fall 2026");
    await press("Start");
    const buttons = pressables().filter(
      (node) => node.props.accessibilityLabel === "Start new semester",
    );
    await act(async () => buttons[buttons.length - 1]!.props.onPress());
    await act(async () => tree!.unmount());
    tree = undefined;
    await act(async () => land({}));
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("never promotes for who can't change roles, from a draft that asked to", async () => {
    await draw("new-semester");
    await type("Fall 2026");
    await act(async () => promoteSwitch()!.props.onValueChange(true));
    await act(async () => tree!.unmount());
    state.permissions = ["members:view", "semester:rollover"];
    await draw("new-semester");
    await press("Start");
    expect(said()).not.toMatch(/full member/);
    const buttons = pressables().filter(
      (node) => node.props.accessibilityLabel === "Start new semester",
    );
    await act(async () => buttons[buttons.length - 1]!.props.onPress());
    expect(state.rollover).toHaveBeenCalledWith(
      expect.objectContaining({ promote_new_members: false }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.not.stringMatching(/full member/),
      }),
    );
  });

  it("keeps the draft when starting fails, and says so", async () => {
    state.rollover.mockRejectedValue(new Error("boom"));
    await draw("new-semester");
    await type("Fall 2026");
    await press("Start");
    const buttons = pressables().filter(
      (node) => node.props.accessibilityLabel === "Start new semester",
    );
    await act(async () => buttons[buttons.length - 1]!.props.onPress());
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't start a new semester\./),
      }),
    );
    expect(nameValue()).toBe("Fall 2026");
  });

  it("holds Start until it has a name, and the switch offline", async () => {
    state.hold = "You're offline";
    await draw("new-semester");
    await press("Start");
    expect(said()).not.toMatch(/End .* and start a new semester\?/);
    expect(promoteSwitch()!.props.disabled).toBe(true);
  });

  it("leaves the promotion switch to who can change roles", async () => {
    state.permissions = ["members:view", "semester:rollover"];
    await draw("new-semester");
    expect(promoteSwitch()).toBeUndefined();
  });

  it("asks before Discard draft throws it away", async () => {
    await draw("new-semester");
    expect(pressable("Discard draft")).toBeUndefined();
    await type("Fall 2026");
    await press("Discard draft");
    expect(said()).toContain("Discard this draft?");
    expect(said()).toContain(
      "The name and dates you entered for the new semester are cleared.",
    );
    await press("Keep editing");
    expect(nameValue()).toBe("Fall 2026");
    await press("Discard draft");
    await press("Discard");
    expect(nameValue()).toBe("");
  });
});
