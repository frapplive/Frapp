import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: [
    "reports:export",
    "chapter-config:view",
    "chapter-config:manage",
  ] as string[],
  config: { analytics_opt_out: false } as Record<string, unknown> | undefined,
  configFailed: false,
  patch: vi.fn(),
  attendance: vi.fn(),
  roster: vi.fn(),
  semesterStart: "2026-01-12" as string | null | undefined,
  hold: null as string | null,
  offline: false,
  exportRows: vi.fn(),
  download: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());
const reportsModule = vi.hoisted(() => ({
  on: true,
  set: vi.fn((): Promise<unknown> => Promise.resolve(null)),
}));

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks/use-feature-module", () => ({
  useFeatureModule: () => ({
    ready: true,
    on: reportsModule.on,
    canManage: state.permissions.includes("chapter-config:manage"),
    pending: false,
    set: reportsModule.set,
  }),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("./reports-export", () => ({
  exportReportRows: state.exportRows,
  downloadLink: state.download,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-org-config", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOrgConfig: () => ({
    data: state.config,
    isError: state.configFailed,
    error: state.configFailed ? new TypeError("Failed to fetch") : null,
    isFetching: false,
    refetch: vi.fn(),
  }),
  usePatchOrgConfig: () => ({ mutateAsync: state.patch }),
  usePendingConfigKeys: () => new Set<string>(),
}));
const mutation = (fn: ReturnType<typeof vi.fn>) => ({
  mutateAsync: fn,
  isPending: false,
});
vi.mock("@repo/hooks/use-reports", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAttendanceReport: () => mutation(state.attendance),
  usePointsReport: () => mutation(vi.fn()),
  useRosterReport: () => mutation(state.roster),
  useServiceReport: () => mutation(vi.fn()),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEvents: () => ({
    data: [{ id: "ev1", name: "Chapter meeting", start_time: null }],
    isPending: false,
    isError: false,
    fetchStatus: "idle",
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMembers: () => ({
    data: [],
    isPending: false,
    isError: false,
    fetchStatus: "idle",
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/standings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useServiceSemesterStart: () => ({
    start: state.semesterStart,
    isError: false,
    refetch: vi.fn(),
  }),
}));

import { ReportsPage } from "./reports-page";

const truncation = { truncated: false, rowLimit: null, note: null };
const draw = (item?: string) =>
  render(
    <ReportsPage
      context={{ permissions: state.permissions, isModuleEnabled: () => true }}
      item={item}
    />,
  );

/** Settings › Chapter › Reports and data (3F10, #7452; R15Settings). */
describe("Chapter › Reports and data", () => {
  beforeEach(() => {
    state.permissions = [
      "reports:export",
      "chapter-config:view",
      "chapter-config:manage",
    ];
    state.config = { analytics_opt_out: false };
    state.configFailed = false;
    state.semesterStart = "2026-01-12";
    state.hold = null;
    state.offline = false;
    for (const fn of [
      state.patch,
      state.attendance,
      state.roster,
      state.exportRows,
      state.download,
      toast,
    ])
      fn.mockReset();
    state.patch.mockResolvedValue({});
    state.exportRows.mockResolvedValue(undefined);
  });

  it("lists the four reports and Chapter analytics", () => {
    draw();
    for (const name of [
      "Attendance",
      "Points",
      "Member roster",
      "Service hours",
    ]) {
      expect(
        screen.getByRole("button", { name: new RegExp(`^${name}`) }),
      ).toBeInTheDocument();
    }
    expect(
      screen.getByRole("switch", { name: "Chapter analytics" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("saves analytics as it flips, and says a failure", async () => {
    state.patch.mockRejectedValue(new TypeError("Failed to fetch"));
    draw();
    await userEvent.click(
      screen.getByRole("switch", { name: "Chapter analytics" }),
    );
    expect(state.patch).toHaveBeenCalledWith({ analytics_opt_out: true });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't change analytics\. /),
      }),
    );
  });

  it("shows analytics as a fact with a lock for a role that can only read it, and holds the switch offline", () => {
    state.permissions = ["chapter-config:view"];
    const { unmount } = draw();
    // A fact, never a greyed switch or a sentence under it.
    expect(
      screen.queryByRole("switch", { name: "Chapter analytics" }),
    ).toBeNull();
    const lock = screen
      .getAllByRole("button", { name: "Locked for your role" })
      .find((mark) => mark.hasAttribute("data-locked"))!;
    expect(lock).toBeDefined();
    expect(lock.parentElement).toHaveTextContent(/^(On|Off)$/);
    expect(screen.queryByText(/Your role can't/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Attendance/ })).toBeNull();
    unmount();
    // Offline is a moment, not a role: still the switch, held.
    state.permissions = ["chapter-config:manage", "chapter-config:view"];
    state.offline = true;
    draw();
    expect(
      screen.getByRole("switch", { name: "Chapter analytics" }),
    ).toBeDisabled();
  });

  it("hides the reports while the chapter has Reports off", () => {
    render(
      <ReportsPage
        context={{
          permissions: state.permissions,
          isModuleEnabled: () => false,
        }}
      />,
    );
    expect(screen.queryByRole("button", { name: /^Attendance/ })).toBeNull();
  });

  it("draws Reports' own switch, which turns it back on while off (#7900)", async () => {
    reportsModule.on = false;
    render(
      <ReportsPage
        context={{
          permissions: state.permissions,
          isModuleEnabled: () => false,
        }}
      />,
    );
    await userEvent.click(screen.getByRole("switch", { name: "Reports" }));
    expect(reportsModule.set).toHaveBeenCalledWith(true);
    reportsModule.on = true;
  });

  it("offers a retry when analytics won't load", () => {
    state.config = undefined;
    state.configFailed = true;
    draw();
    expect(
      screen.getByText("Couldn't load the chapter's privacy settings."),
    ).toBeInTheDocument();
  });

  it("opens a report inside the window and comes back", async () => {
    draw();
    await userEvent.click(
      screen.getByRole("button", { name: /^Member roster/ }),
    );
    expect(
      screen.getByText("Generate a report to preview it here."),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Reports and data/ }),
    );
    expect(
      screen.getByRole("switch", { name: "Chapter analytics" }),
    ).toBeInTheDocument();
  });

  it("generates a preview and exports it as a CSV", async () => {
    state.roster.mockResolvedValue({
      payload: [{ name: "Alex Kim", role: "Member" }],
      truncation,
    });
    draw("roster");
    await userEvent.click(
      screen.getByRole("button", { name: "Generate report" }),
    );
    expect(state.roster).toHaveBeenCalledWith({ format: "json" });
    expect(screen.getByRole("cell", { name: "Alex Kim" })).toBeInTheDocument();
    expect(screen.getByText("Preview · 1 row")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: /CSV/ }));
    expect(state.exportRows).toHaveBeenCalledWith(
      [{ name: "Alex Kim", role: "Member" }],
      "roster",
      "csv",
    );
  });

  it("sends this semester's start with an attendance report", async () => {
    state.attendance.mockResolvedValue({ payload: [], truncation });
    draw("attendance");
    await userEvent.click(
      screen.getByRole("button", { name: "Generate report" }),
    );
    expect(state.attendance).toHaveBeenCalledWith({
      format: "json",
      body: { event_id: undefined, start_date: "2026-01-12" },
    });
    expect(
      screen.getByText("Nothing in this chapter matches these filters."),
    ).toBeInTheDocument();
  });

  it("says a failed run in the preview and a toast", async () => {
    state.roster.mockRejectedValue(new TypeError("Failed to fetch"));
    draw("roster");
    await userEvent.click(
      screen.getByRole("button", { name: "Generate report" }),
    );
    expect(
      screen.getAllByText("Couldn't generate member roster report").length,
    ).toBeGreaterThan(0);
    expect(toast).toHaveBeenCalled();
  });

  it("marks a cut report as incomplete", async () => {
    state.roster.mockResolvedValue({
      payload: [{ name: "Alex Kim" }],
      truncation: { truncated: true, rowLimit: 5000, note: null },
    });
    draw("roster");
    await userEvent.click(
      screen.getByRole("button", { name: "Generate report" }),
    );
    expect(screen.getByText("Incomplete report")).toBeInTheDocument();
    expect(
      screen.getByText(/Capped at 5,000 rows\. This preview/),
    ).toBeInTheDocument();
  });

  it("holds Generate while the subscription doesn't allow it", async () => {
    state.hold = "Payment past due";
    draw("roster");
    await userEvent.click(
      screen.getByRole("button", { name: "Generate report" }),
    );
    expect(state.roster).not.toHaveBeenCalled();
  });

  it("is closed to a role with neither reports nor the config", () => {
    state.permissions = ["members:view"];
    draw();
    expect(
      screen.getByText(/Your role can't export chapter data/),
    ).toBeInTheDocument();
  });
});
