import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: [
    "reports:export",
    "chapter-config:view",
    "chapter-config:manage",
  ] as string[],
  reportsOn: true,
  config: { analytics_opt_out: false } as Record<string, unknown> | undefined,
  configFailed: false,
  patch: vi.fn(),
  roster: vi.fn(),
  hold: null as string | null,
  offline: false,
  open: vi.fn(),
  shareCsv: vi.fn(),
  shareFile: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());
const reportsModule = vi.hoisted(() => ({
  on: true,
  set: vi.fn((): Promise<unknown> => Promise.resolve(null)),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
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
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => state.open,
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: (key: string) => key !== "reports" || state.reportsOn,
  }),
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@/lib/chat/share-csv", () => ({ shareCsv: state.shareCsv }));
vi.mock("@/lib/more/document-file", () => ({
  shareNamedFile: state.shareFile,
}));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  usePermissionList: () => state.permissions,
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
vi.mock("@repo/hooks/use-reports", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAttendanceReport: () => ({ mutateAsync: vi.fn(), isPending: false }),
  usePointsReport: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRosterReport: () => ({ mutateAsync: state.roster, isPending: false }),
  useServiceReport: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEvents: () => ({
    data: [],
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
    start: null,
    isError: false,
    refetch: vi.fn(),
  }),
}));

import { ReportsScreen } from "@/frapp/settings/reports-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const truncation = { truncated: false, rowLimit: null, note: null };

/** Settings › Chapter › Reports and data on the phone (3F10, #7452). */
describe("the phone's Chapter › Reports and data", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = [
      "reports:export",
      "chapter-config:view",
      "chapter-config:manage",
    ];
    state.reportsOn = true;
    state.config = { analytics_opt_out: false };
    state.configFailed = false;
    state.hold = null;
    state.offline = false;
    state.patch.mockResolvedValue({});
    state.shareCsv.mockResolvedValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (item?: string) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ReportsScreen item={item} />
        </FrappUi>,
      );
    });
  };
  const pressable = (label: string) =>
    tree!.root
      .findAll((node) => (node.type as unknown) === "Pressable")
      .find((node) =>
        String(node.props.accessibilityLabel ?? "").startsWith(label),
      );
  const analyticsSwitch = () =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === "Chapter analytics" &&
        typeof node.props.onValueChange === "function",
    );

  it("lists the four reports and Chapter analytics, as web", async () => {
    await draw();
    const said = screenText(tree!);
    for (const name of [
      "Attendance",
      "Points",
      "Member roster",
      "Service hours",
      "Chapter analytics",
    ]) {
      expect(said).toContain(name);
    }
  });

  it("opens a report as its own screen", async () => {
    await draw();
    await act(async () => pressable("Member roster")!.props.onPress());
    expect(state.open).toHaveBeenCalledWith(
      expect.stringContaining("page=reports&item=roster"),
    );
  });

  it("saves analytics as it flips, and locks it for a reader and offline", async () => {
    await draw();
    await act(async () => analyticsSwitch().props.onValueChange(false));
    expect(state.patch).toHaveBeenCalledWith({ analytics_opt_out: true });
    act(() => tree?.unmount());
    state.permissions = ["chapter-config:view"];
    await draw();
    // A reader sees it as a fact: On, with a lock, never a greyed switch.
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === "Chapter analytics" &&
          typeof node.props.onValueChange === "function",
      ),
    ).toHaveLength(0);
    expect(screenText(tree!)).toContain("On");
    expect(screenText(tree!)).not.toContain("Member roster");
    act(() => tree?.unmount());
    state.permissions = ["chapter-config:view", "chapter-config:manage"];
    state.offline = true;
    await draw();
    expect(analyticsSwitch().props.disabled).toBe(true);
  });

  it("hides the reports while the chapter has Reports off", async () => {
    state.reportsOn = false;
    await draw();
    expect(screenText(tree!)).not.toContain("Member roster");
  });

  it("generates a report and shares its CSV", async () => {
    state.roster.mockResolvedValue({
      payload: [{ name: "Alex Kim", role: "Member" }],
      truncation,
    });
    await draw("roster");
    expect(screenText(tree!)).toContain(
      "Generate a report to preview it here.",
    );
    await act(async () => pressable("Generate report")!.props.onPress());
    expect(state.roster).toHaveBeenCalledWith({ format: "json" });
    expect(screenText(tree!)).toContain("Alex Kim");
    await act(async () => pressable("Export")!.props.onPress());
    await act(async () => pressable("Share as CSV")!.props.onPress());
    expect(state.shareCsv).toHaveBeenCalledWith(
      [{ name: "Alex Kim", role: "Member" }],
      "roster",
      "Member roster",
    );
  });

  it("says a failed run", async () => {
    state.roster.mockRejectedValue(new TypeError("Failed to fetch"));
    await draw("roster");
    await act(async () => pressable("Generate report")!.props.onPress());
    expect(screenText(tree!)).toContain(
      "Couldn't generate member roster report",
    );
    expect(toast).toHaveBeenCalled();
  });

  it("holds Generate while the subscription doesn't allow it", async () => {
    state.hold = "Payment past due";
    await draw("roster");
    await act(async () => pressable("Generate report")!.props.onPress());
    expect(state.roster).not.toHaveBeenCalled();
  });

  it("is closed to a role with neither", async () => {
    state.permissions = ["members:view"];
    await draw();
    expect(screenText(tree!)).toContain("Your role can't export chapter data.");
  });
});
