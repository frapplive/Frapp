import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inSettings } from "@/tests/in-settings";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  on: true,
  tab: "points",
  config: null as Record<string, unknown> | null,
  configFailed: false,
  goals: null as Record<string, unknown> | null,
  goalsFailed: false,
  patch: vi.fn(),
  setGoal: vi.fn(),
  offline: false,
  vocabulary: {} as Record<string, string>,
}));
const toast = vi.hoisted(() => vi.fn());

// The tools' rows and views have their own spec (`points-tools.spec.tsx`).
vi.mock("./points-tools", () => ({
  PointsLedgerRow: () => <p>ledger row</p>,
  PointsLedgerView: () => <p>ledger view</p>,
  ServiceHistoryRow: () => <p>service history row</p>,
  ServiceHistoryView: () => <p>service history view</p>,
  ServiceReviewRow: () => <p>service review row</p>,
  ServiceReviewView: () => <p>service review view</p>,
}));
// Study hours' too (`study-hours.spec.tsx`); its view draws its own way back.
vi.mock("./study-hours", async () => {
  const { useFeatureViewBack } = await import("./feature-page");
  function StudyHoursView({ item }: { item?: string }) {
    const back = useFeatureViewBack();
    return (
      <button type="button" onClick={back.onBack}>
        {`study hours of ${item ?? "everyone"}, back to ${back.to}`}
      </button>
    );
  }
  return {
    StudyHoursRow: () => <p>study hours row</p>,
    StudyHoursView,
  };
});
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/settings/chapter/points",
  useSearchParams: () => new URLSearchParams(`tab=${state.tab}`),
}));
vi.mock("./who-can", () => ({
  WhoCanGroup: () => <p>Permissions</p>,
  PermissionView: () => null,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useFeatureModule: () => ({
      ready: true,
      on: state.on,
      canManage: state.permissions.includes("*"),
      pending: false,
      set: vi.fn(),
    }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
    usePermissionList: () => state.permissions,
  };
});
// The page's model reads these from their own modules, not the barrel.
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

import { contentIsLoading } from "@repo/ui/web/hold-content";
import { PointsPage } from "./points-page";

const CONFIG = {
  points: { adjustment_rate_limit_per_hour: 10, anomaly_threshold: 500 },
  service: { minutes_per_point: 30 },
  workflows: [{ key: "wf_hours_receipt", label: "", enabled: false }],
};
const GOALS = {
  points: { everyone: 120, roles: [] },
  service: { everyone: 1200, roles: [{ role_id: "r2", target: null }] },
};

describe("Settings › Chapter › Points and hours", () => {
  beforeEach(() => {
    state.permissions = ["*"];
    state.on = true;
    state.tab = "points";
    state.config = CONFIG;
    state.configFailed = false;
    state.goals = GOALS;
    state.goalsFailed = false;
    state.offline = false;
    state.vocabulary = {};
    state.patch.mockReset();
    state.patch.mockResolvedValue({});
    state.setGoal.mockReset();
    state.setGoal.mockResolvedValue({});
    toast.mockReset();
  });

  it("shows Points' limits and goal, in the chapter's word", () => {
    state.vocabulary = { point: "merit", points: "merits" };
    render(<PointsPage />);
    expect(screen.getByRole("heading", { name: "Rules" })).toBeInTheDocument();
    expect(
      screen.getByLabelText("Adjustments per officer each hour"),
    ).toHaveValue("10");
    expect(
      screen.getByLabelText("Flag adjustments of this many merits or more"),
    ).toHaveValue("500");
    expect(screen.getByText("Merits goal")).toBeInTheDocument();
    expect(screen.getByText("120 merits")).toBeInTheDocument();
  });

  it("draws nothing under the rules until they are in (#9265)", () => {
    state.config = null;
    const view = render(<PointsPage />);
    expect(screen.getByRole("heading", { name: "Rules" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Tools" })).toBeNull();
    state.config = CONFIG;
    view.rerender(<PointsPage />);
    expect(screen.getByRole("heading", { name: "Tools" })).toBeInTheDocument();
  });

  it("stands Tools under Rules, and Permissions last beside them (#9424)", () => {
    render(<PointsPage />);
    const at = (name: string) =>
      screen.getByRole("heading", { name }).closest("section")!.parentElement!;
    expect(at("Tools")).toBe(at("Rules"));
    expect(at("Goal").previousElementSibling).toBe(at("Rules"));
    expect(at("Goal").lastElementChild).toHaveTextContent("Permissions");
  });

  it("saves a limit on leaving its field, with the other as stored", async () => {
    render(<PointsPage />);
    const field = screen.getByLabelText("Adjustments per officer each hour");
    await userEvent.clear(field);
    await userEvent.type(field, "4");
    await userEvent.tab();
    expect(state.patch).toHaveBeenCalledWith({
      points: { adjustment_rate_limit_per_hour: 4, anomaly_threshold: 500 },
    });
  });

  it("says a number out of range and sends nothing", async () => {
    render(<PointsPage />);
    const field = screen.getByLabelText("Adjustments per officer each hour");
    await userEvent.clear(field);
    await userEvent.type(field, "0");
    await userEvent.tab();
    expect(screen.getByText("Use a whole number from 1.")).toBeInTheDocument();
    expect(state.patch).not.toHaveBeenCalled();
  });

  it("has two tabs, Points and Hours", () => {
    render(<PointsPage />);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Points",
      "Hours",
    ]);
    expect(screen.getByText("ledger row")).toBeInTheDocument();
    expect(screen.queryByText("service review row")).toBeNull();
  });

  it("shows Service hours' rate, its example and the proof switch under Hours", async () => {
    state.tab = "hours";
    render(<PointsPage />);
    expect(screen.getByLabelText("Minutes of service per point")).toHaveValue(
      "30",
    );
    expect(
      screen.getByText(/A 3-hour shift earns 6 points/),
    ).toBeInTheDocument();
    expect(screen.getByText("20 hours, 1 role differs")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("switch", { name: "Ask for proof" }),
    );
    expect(state.patch).toHaveBeenCalledWith({
      workflows: [{ key: "wf_hours_receipt", enabled: true }],
    });
  });

  it("says a failed proof switch", async () => {
    state.tab = "hours";
    state.patch.mockRejectedValue(new Error("boom"));
    render(<PointsPage />);
    await userEvent.click(
      screen.getByRole("switch", { name: "Ask for proof" }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringContaining("Couldn't make proof required"),
      }),
    );
  });

  it("keeps Study hours, then service hours to review and reviewed, under Hours' Tools", () => {
    state.tab = "hours";
    render(<PointsPage />);
    expect(screen.getByRole("heading", { name: "Tools" })).toBeInTheDocument();
    expect(screen.getAllByText(/ row$/).map((row) => row.textContent)).toEqual([
      "study hours row",
      "service review row",
      "service history row",
    ]);
  });

  it("gives each Hours tool only to the role that has it", () => {
    state.tab = "hours";
    state.permissions = ["geofences:manage"];
    const { unmount } = render(<PointsPage />);
    expect(screen.getByText("study hours row")).toBeInTheDocument();
    expect(screen.queryByText("service review row")).toBeNull();
    unmount();
    state.permissions = ["members:view"];
    render(<PointsPage />);
    expect(screen.queryByRole("heading", { name: "Tools" })).toBeNull();
  });

  it("opens Study hours whole, with its own way back to Hours", async () => {
    inSettings(
      "/settings/chapter/points?tab=hours&view=study-hours",
      (level) => <PointsPage {...level} />,
    );
    expect(screen.queryByRole("tab")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", {
        name: "study hours of everyone, back to Hours",
      }),
    );
    expect(
      await screen.findByRole("tab", { name: "Hours" }),
    ).toBeInTheDocument();
  });

  it("opens straight to one person's study hours from the address", () => {
    state.tab = "hours";
    render(<PointsPage view="study-hours" item="u1" />);
    expect(
      screen.getByText("study hours of u1, back to Hours"),
    ).toBeInTheDocument();
  });

  it("shows only the switch while the module is off", () => {
    state.on = false;
    render(<PointsPage />);
    expect(screen.queryByRole("heading", { name: "Rules" })).toBeNull();
  });

  it("shows each rule as a fact with a lock for a role that can't change them", () => {
    state.permissions = ["chapter-config:view"];
    render(<PointsPage />);
    // Its number and a lock whose word is why, never a greyed field.
    expect(
      screen.queryByLabelText("Adjustments per officer each hour"),
    ).toBeNull();
    expect(
      screen.getByText("Adjustments per officer each hour"),
    ).toBeInTheDocument();
    // Every lock now says the same short word, the section's own as well.
    const locks = screen
      .getAllByRole("button", { name: "Locked for your role" })
      .filter((lock) => /^\d+/.test(lock.parentElement?.textContent ?? ""));
    expect(locks).toHaveLength(2);
    expect(screen.queryByText(/Your role can't/)).toBeNull();
  });

  it("locks the rules while offline", () => {
    state.offline = true;
    render(<PointsPage />);
    expect(
      screen.getByLabelText("Adjustments per officer each hour"),
    ).toBeDisabled();
  });

  it("isn't counted as drawn until the rules are read", () => {
    state.config = null;
    const { rerender } = render(<PointsPage />);
    expect(screen.getByRole("status", { name: "Rules" })).toBeInTheDocument();
    expect(contentIsLoading()).toBe(true);
    state.config = CONFIG;
    rerender(<PointsPage />);
    expect(contentIsLoading()).toBe(false);
  });

  it("says a failed read with a retry", () => {
    state.config = null;
    state.configFailed = true;
    render(<PointsPage />);
    expect(screen.getByText("Couldn't load the rules.")).toBeInTheDocument();
  });

  describe("a goal's view", () => {
    it("saves everyone's goal in minutes", async () => {
      render(<PointsPage view="goal-service" />);
      const field = screen.getByLabelText("Everyone (hours)");
      expect(field).toHaveValue("20");
      await userEvent.clear(field);
      await userEvent.type(field, "25");
      await userEvent.tab();
      expect(state.setGoal).toHaveBeenCalledWith({
        everyone: 1500,
        roles: [{ role_id: "r2", target: null }],
      });
    });

    it("lists a role set apart and takes it off", async () => {
      render(<PointsPage view="goal-service" />);
      expect(screen.getByLabelText("Alumni (hours)")).toHaveValue("");
      await userEvent.click(
        screen.getByRole("button", {
          name: "Remove Alumni's own service hours goal",
        }),
      );
      expect(state.setGoal).toHaveBeenCalledWith({ everyone: 1200, roles: [] });
    });

    it("says a failed save in an error toast", async () => {
      state.setGoal.mockRejectedValue(new Error("boom"));
      render(<PointsPage view="goal-points" />);
      const field = screen.getByLabelText("Everyone (points)");
      await userEvent.clear(field);
      await userEvent.type(field, "90");
      await userEvent.tab();
      await vi.waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({
            tone: "error",
            line: expect.stringMatching(/Couldn't save the points goal/),
          }),
        ),
      );
    });

    it("says a failed read with a retry", () => {
      state.goals = null;
      state.goalsFailed = true;
      render(<PointsPage view="goal-service" />);
      expect(screen.getByText("Couldn't load the goals.")).toBeInTheDocument();
    });

    it("shows the goal as a fact with a lock for a role that can't change it", () => {
      state.permissions = ["chapter-config:view", "members:view"];
      render(<PointsPage view="goal-points" />);
      expect(screen.queryByLabelText("Everyone (points)")).toBeNull();
      const [everyone] = screen.getAllByRole("button", {
        name: "Locked for your role",
      });
      expect(everyone!.parentElement).toHaveTextContent(/^120 points$/);
      expect(
        screen.queryByRole("button", { name: /Different goal for a role/ }),
      ).toBeNull();
      expect(screen.queryByText(/Your role can't/)).toBeNull();
    });
  });
});
