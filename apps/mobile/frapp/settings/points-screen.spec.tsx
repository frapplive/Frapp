import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  on: true,
  config: null as Record<string, unknown> | null,
  configFailed: false,
  goals: null as Record<string, unknown> | null,
  goalsFailed: false,
  patch: vi.fn(),
  setGoal: vi.fn(),
  offline: false,
  vocabulary: {} as Record<string, string>,
  pushed: [] as string[],
}));
const toast = vi.hoisted(() => vi.fn());

// The tools' rows and screens have their own spec (`points-tools.spec.tsx`).
vi.mock("./points-tools", async () => {
  const { createElement } = await import("react");
  const row = (name: string) => () => createElement("Text", null, name);
  return {
    PointsLedgerRow: row("Ledger row"),
    ServiceHistoryRow: row("Service history row"),
    ServiceReviewRow: row("Service review row"),
    StudyHoursRow: row("Study hours row"),
  };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => (route: string) => state.pushed.push(route),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    usePermissionList: () => state.permissions,
    useFeatureModule: () => ({
      ready: true,
      on: state.on,
      canManage: true,
      pending: false,
      set: vi.fn(),
    }),
    useWhoCan: () => ({
      loading: false,
      failed: false,
      retry: vi.fn(),
      hues: new Map(),
      rowsFor: () => [],
      viewOf: () => null,
    }),
  };
});
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({
    data: { org_archetype: "ifc", vocabulary: state.vocabulary },
  }),
}));
vi.mock("@repo/hooks/use-org-config", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOrgConfig: () => ({
    data: state.config ?? undefined,
    isPending: !state.config && !state.configFailed,
    errorUpdateCount: state.configFailed ? 1 : 0,
    failureCount: 0,
    fetchStatus: state.config || state.configFailed ? "idle" : "fetching",
    isError: state.configFailed,
    isFetching: false,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  }),
  usePatchOrgConfig: () => ({ mutateAsync: state.patch, isPending: false }),
}));
vi.mock("@repo/hooks/chapter-goals", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterGoals: () => ({
    data: state.goals ?? undefined,
    isPending: !state.goals && !state.goalsFailed,
    isError: state.goalsFailed,
    isFetching: false,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  }),
  useSetChapterGoals: () => ({ mutateAsync: state.setGoal, isPending: false }),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoles: () => ({
    data: [
      { id: "r1", name: "New member" },
      { id: "r2", name: "Alumni" },
    ],
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

import { setContentGate } from "@repo/ui/phone/hold-content";
import { GoalScreen } from "@/frapp/settings/goal-view";
import { PointsScreen } from "@/frapp/settings/points-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const CONFIG = {
  points: { adjustment_rate_limit_per_hour: 10, anomaly_threshold: 500 },
  service: { minutes_per_point: 30 },
  workflows: [{ key: "wf_hours_receipt", label: "", enabled: false }],
};
const GOALS = {
  points: { everyone: 120, roles: [] },
  service: { everyone: 1200, roles: [{ role_id: "r2", target: null }] },
};

/** Settings › Chapter › Points and hours on the phone (3F9, #7451). */
describe("the phone's Chapter › Points and hours", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["*"];
    state.on = true;
    state.config = CONFIG;
    state.configFailed = false;
    state.goals = GOALS;
    state.goalsFailed = false;
    state.offline = false;
    state.vocabulary = {};
    state.pushed = [];
    state.patch.mockResolvedValue({});
    state.setGoal.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const field = (label: string) =>
    tree!.root.find(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        node.props.accessibilityLabel === label,
    );
  const typed = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        node.props.accessibilityLabel === label,
    );
  /** The locks whose word is `why`: a value the viewer can't change. */
  const locks = (why: string) =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === why,
    );
  const typeInto = async (label: string, next: string) => {
    await act(async () => field(label).props.onChangeText(next));
    await act(async () => field(label).props.onBlur());
  };
  const control = (label: string, prop: string) =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props[prop] === "function",
    );

  it("draws nothing under the rules until they are in (#9265)", async () => {
    state.config = null;
    await draw(<PointsScreen tab="points" />);
    expect(screenText(tree!)).toContain("Rules");
    expect(screenText(tree!)).not.toContain("Points goal");
    state.config = CONFIG;
    await draw(<PointsScreen tab="points" />);
    expect(screenText(tree!)).toContain("Points goal");
  });

  it("shows Points' limits and goal in the chapter's word", async () => {
    state.vocabulary = { point: "merit", points: "merits" };
    await draw(<PointsScreen tab="points" />);
    const said = screenText(tree!);
    expect(said).toContain("Rules");
    expect(said).toContain("Merits goal");
    expect(said).toContain("120 merits");
    expect(field("Adjustments per officer each hour").props.value).toBe("10");
    expect(
      field("Flag adjustments of this many merits or more").props.value,
    ).toBe("500");
  });

  it("saves a limit on leaving its field", async () => {
    await draw(<PointsScreen tab="points" />);
    await typeInto("Adjustments per officer each hour", "4");
    expect(state.patch).toHaveBeenCalledWith({
      points: { adjustment_rate_limit_per_hour: 4, anomaly_threshold: 500 },
    });
  });

  it("says a number out of range and sends nothing", async () => {
    await draw(<PointsScreen tab="points" />);
    await typeInto("Adjustments per officer each hour", "0");
    expect(screenText(tree!)).toContain("Use a whole number from 1.");
    expect(state.patch).not.toHaveBeenCalled();
  });

  it("shows Service hours' rate and flips the proof switch", async () => {
    await draw(<PointsScreen tab="hours" />);
    expect(screenText(tree!)).toContain("A 3-hour shift earns 6 points");
    await act(async () =>
      control("Ask for proof", "onValueChange").props.onValueChange(true),
    );
    expect(state.patch).toHaveBeenCalledWith({
      workflows: [{ key: "wf_hours_receipt", enabled: true }],
    });
  });

  it("says a failed proof switch", async () => {
    state.patch.mockRejectedValue(new Error("boom"));
    await draw(<PointsScreen tab="hours" />);
    await act(async () =>
      control("Ask for proof", "onValueChange").props.onValueChange(true),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringContaining("Couldn't make proof required"),
      }),
    );
  });

  it("pushes a goal's own screen from its row", async () => {
    await draw(<PointsScreen tab="hours" />);
    await act(async () =>
      tree!.root
        .find(
          (node) =>
            typeof node.props.onOpen === "function" &&
            node.props.title === "Service hours goal",
        )
        .props.onOpen(),
    );
    expect(state.pushed[0]).toContain("view=goal-service");
  });

  it("has two tabs, and Hours' tools start with who owes study hours", async () => {
    await draw(<PointsScreen tab="hours" />);
    const said = screenText(tree!);
    expect(said).toContain("Points");
    expect(said).toContain("Hours");
    expect(said).not.toContain("Study hours goal");
    expect(said.indexOf("Study hours row")).toBeGreaterThan(-1);
    expect(said.indexOf("Study hours row")).toBeLessThan(
      said.indexOf("Service review row"),
    );
  });

  it("shows whoever only manages study hours their tool and no empty heading", async () => {
    state.permissions = ["geofences:manage"];
    await draw(<PointsScreen tab="hours" />);
    const said = screenText(tree!);
    expect(said).toContain("Study hours row");
    expect(said).not.toContain("Service review row");
    expect(said).not.toContain("Rules");
    expect(said).not.toContain("Goal");
  });

  it("offers no study hours tool to a role that can't manage them", async () => {
    state.permissions = ["service:approve"];
    await draw(<PointsScreen tab="hours" />);
    const said = screenText(tree!);
    expect(said).toContain("Service history row");
    expect(said).not.toContain("Study hours row");
  });

  it("locks the rules for a role that can't change them", async () => {
    state.permissions = ["chapter-config:view"];
    await draw(<PointsScreen tab="points" />);
    // Each rule is a fact, its number and a lock whose word says why.
    expect(typed("Adjustments per officer each hour")).toHaveLength(0);
    expect(screenText(tree!)).toContain("Adjustments per officer each hour");
    expect(locks("Locked for your role").length).toBe(2);
    expect(screenText(tree!)).not.toContain("Your role can't change these.");
  });

  it("locks the rules while offline", async () => {
    state.offline = true;
    await draw(<PointsScreen tab="points" />);
    expect(field("Adjustments per officer each hour").props.editable).toBe(
      false,
    );
  });

  it("isn't counted as drawn until the rules are read", async () => {
    const drawn = vi.fn();
    state.config = null;
    await draw(<PointsScreen tab="points" />);
    setContentGate(() => drawn);
    expect(drawn).not.toHaveBeenCalled();
    state.config = CONFIG;
    await act(async () =>
      tree!.update(
        <FrappUi>
          <PointsScreen tab="points" />
        </FrappUi>,
      ),
    );
    expect(drawn).toHaveBeenCalledOnce();
  });

  it("says a failed read", async () => {
    state.config = null;
    state.configFailed = true;
    await draw(<PointsScreen tab="points" />);
    expect(screenText(tree!)).toContain("Couldn't load the rules.");
  });

  describe("a goal's screen", () => {
    it("saves everyone's goal in minutes", async () => {
      await draw(<GoalScreen metric="service" />);
      expect(field("Everyone (hours)").props.value).toBe("20");
      await typeInto("Everyone (hours)", "25");
      expect(state.setGoal).toHaveBeenCalledWith({
        everyone: 1500,
        roles: [{ role_id: "r2", target: null }],
      });
    });

    it("takes a role's own goal off", async () => {
      await draw(<GoalScreen metric="service" />);
      await act(async () =>
        control(
          "Remove Alumni's own service hours goal",
          "onPress",
        ).props.onPress(),
      );
      expect(state.setGoal).toHaveBeenCalledWith({ everyone: 1200, roles: [] });
    });

    it("says a failed read", async () => {
      state.goals = null;
      state.goalsFailed = true;
      await draw(<GoalScreen metric="service" />);
      expect(screenText(tree!)).toContain("Couldn't load the goals.");
    });

    it("holds the goal for a role that can't change it", async () => {
      state.permissions = ["chapter-config:view", "members:view"];
      await draw(<GoalScreen metric="points" />);
      expect(typed("Everyone (points)")).toHaveLength(0);
      expect(locks("Locked for your role").length).toBeGreaterThan(0);
      expect(screenText(tree!)).not.toContain("Your role can't change these.");
    });
  });
});
