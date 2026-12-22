import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  vocabulary: {} as Record<string, string>,
  transactions: [] as unknown[] | undefined,
  transactionsFailed: false,
  transactionsCall: vi.fn(),
  members: [] as unknown[],
  entries: [] as unknown[] | undefined,
  entriesFailed: false,
  zones: [] as unknown[] | undefined,
  zonesFailed: false,
  adjust: vi.fn(),
  proof: vi.fn(),
  review: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  hold: null as string | null,
  pushed: [] as string[],
}));
const toast = vi.hoisted(() => vi.fn());
const { query, permissions, displayNames } = vi.hoisted(() => {
  const query = (data: unknown, failed: boolean) => ({
    data,
    isPending: data === undefined && !failed,
    isError: failed,
    isFetching: false,
    isSuccess: data !== undefined,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  });
  const permissions = () => ({ data: { permissions: state.permissions } });
  const names: Record<string, string> = {
    u1: "Alex Rivera",
    u2: "Jordan Park",
  };
  const displayNames = () => ({
    byId: names,
    nameFor: (id: string) => names[id] ?? null,
  });
  return { query, permissions, displayNames };
});

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@/frapp/shell/use-shell-nav", () => ({
  useShellNav: () => (route: string) => state.pushed.push(route),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    Linking: { openURL: vi.fn(() => Promise.resolve(true)) },
  };
});
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAccent: () => null,
  useMyPermissions: permissions,
  usePermissionList: () => state.permissions,
  useGeofences: () => query(state.zones, state.zonesFailed),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: permissions,
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({
    data: { org_archetype: "ifc", vocabulary: state.vocabulary },
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMemberDisplayNames: displayNames,
  useMembers: () => ({ data: state.members }),
}));
vi.mock("@repo/hooks/use-org-config", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOrgConfig: () => ({
    data: {
      points: { anomaly_threshold: 50, adjustment_rate_limit_per_hour: 20 },
    },
    isSuccess: true,
  }),
}));
vi.mock("@repo/hooks/use-points", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePointsTransactions: (options: unknown) => {
    state.transactionsCall(options);
    return query(state.transactions, state.transactionsFailed);
  },
  useAdjustPoints: () => ({
    mutateAsync: state.adjust,
    isPending: false,
    reset: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-service-entries", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useServiceEntries: () => query(state.entries, state.entriesFailed),
  useGetServiceProofUrl: () => ({ mutateAsync: state.proof, isPending: false }),
  useReviewServiceEntry: () => ({
    mutateAsync: state.review,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-study", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGeofences: () => query(state.zones, state.zonesFailed),
  useUpdateGeofence: () => ({ mutateAsync: state.update, isPending: false }),
  useDeleteGeofence: () => ({ mutateAsync: state.remove, isPending: false }),
}));

import {
  PointsLedgerRow,
  PointsLedgerScreen,
  ServiceHistoryRow,
  ServiceHistoryScreen,
  ServiceReviewRow,
  ServiceReviewScreen,
  StudyZonesRow,
  StudyZonesScreen,
} from "@/frapp/settings/points-tools";
import { Linking } from "react-native";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const library = {
  id: "z1",
  name: "Main library",
  is_active: true,
  points_per_interval: 1,
  minutes_per_point: 30,
  min_session_minutes: 15,
  pause_grace_minutes: 5,
};

/** Settings › Chapter › Points and hours' tools on the phone (3F9, #7451). */
describe("the phone's Points and hours tools", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.permissions = ["*"];
    state.vocabulary = {};
    state.transactions = [
      {
        id: "t1",
        user_id: "u1",
        amount: -5,
        category: "FINE",
        description: "Missed chapter",
        metadata: { flagged: true },
      },
      { id: "t2", user_id: "u2", amount: 10, category: "MANUAL" },
    ];
    state.transactionsFailed = false;
    state.members = [
      { user_id: "u1", display_name: "Alex Rivera" },
      { user_id: "me", display_name: "Me" },
    ];
    state.entries = [
      {
        id: "e1",
        user_id: "u1",
        date: "2026-11-20",
        status: "APPROVED",
        duration_minutes: 60,
        proof_path: "proof/e1.jpg",
        awarded_points: 2,
      },
      {
        id: "e3",
        user_id: "u2",
        date: "2026-11-25",
        status: "PENDING",
        duration_minutes: 90,
        description: "Park cleanup",
      },
      { id: "e4", user_id: "me", date: "2026-11-24", status: "PENDING" },
    ];
    state.entriesFailed = false;
    state.zones = [library];
    state.zonesFailed = false;
    state.hold = null;
    state.pushed = [];
    for (const mock of [
      state.adjust,
      state.review,
      state.proof,
      state.update,
      state.remove,
      state.transactionsCall,
      toast,
    ]) {
      mock.mockReset();
    }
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
  const said = () => screenText(tree!);
  const withProps = (match: (props: Record<string, unknown>) => boolean) =>
    tree!.root.find(
      (node) =>
        typeof node.type !== "string" &&
        match(node.props as Record<string, unknown>),
    );
  const button = (label: string) =>
    withProps((props) => props.label === label && "onPress" in props);
  const row = (title: string) =>
    withProps((props) => props.title === title && "onOpen" in props);
  /** The last picker with this name: a sheet's, over the screen's filter. */
  const picker = (label: string) =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.type !== "string" &&
          node.props.label === label &&
          Array.isArray(node.props.options),
      )
      .at(-1)!;

  describe("Points ledger", () => {
    it("opens the ledger from its row, and hides it from a role that can't see it", async () => {
      await draw(<PointsLedgerRow />);
      await act(async () =>
        (row("Points ledger").props.onOpen as () => void)(),
      );
      expect(state.pushed[0]).toContain("view=ledger");
      act(() => tree?.unmount());
      state.permissions = ["members:view"];
      await draw(<PointsLedgerRow />);
      expect(said()).not.toContain("Points ledger");
    });

    it("lists the transactions, their limits and flags, in the chapter's word", async () => {
      state.vocabulary = { point: "merit", points: "merits" };
      await draw(<PointsLedgerScreen />);
      expect(said()).toContain("Merits ledger");
      expect(said()).toContain("Flags at ±50 merits");
      expect(said()).toContain("Alex Rivera");
      expect(said()).toContain("-5");
      expect(said()).toContain("Flagged");
    });

    it("filters to what is flagged", async () => {
      await draw(<PointsLedgerScreen />);
      await act(async () =>
        (picker("Show").props.onChange as (value: string) => void)("FLAGGED"),
      );
      expect(state.transactionsCall).toHaveBeenLastCalledWith(
        expect.objectContaining({ flagged: true }),
      );
    });

    it("adjusts a member's points", async () => {
      state.adjust.mockResolvedValue({});
      await draw(<PointsLedgerScreen />);
      await act(async () =>
        (button("Adjust points").props.onPress as () => void)(),
      );
      await act(async () =>
        (picker("Member").props.onChange as (value: string) => void)("u1"),
      );
      const [reason] = tree!.root.findAll(
        (node) =>
          node.props.placeholder === "Why, and which rule it follows." &&
          typeof node.props.onChangeText === "function",
      );
      await act(async () =>
        (reason!.props.onChangeText as (value: string) => void)(
          "Hosted the rush event",
        ),
      );
      await act(async () =>
        (button("Submit adjustment").props.onPress as () => void)(),
      );
      expect(state.adjust).toHaveBeenCalledWith({
        target_user_id: "u1",
        amount: 10,
        category: "MANUAL",
        reason: "Hosted the rush event",
      });
    });

    it("holds Adjust while writes can't be made, and offers none to a reader", async () => {
      state.hold = "You're offline";
      await draw(<PointsLedgerScreen />);
      expect(button("Adjust points").props.unmet).toBe("You're offline");
      act(() => tree?.unmount());
      state.permissions = ["points:view_all"];
      await draw(<PointsLedgerScreen />);
      expect(() => button("Adjust points")).toThrow();
    });

    it("says empty and failed", async () => {
      state.transactions = [];
      await draw(<PointsLedgerScreen />);
      expect(said()).toContain("No points have been recorded yet.");
      act(() => tree?.unmount());
      state.transactions = undefined;
      state.transactionsFailed = true;
      await draw(<PointsLedgerScreen />);
      expect(said()).toContain("Couldn't load the ledger.");
    });
  });

  describe("Waiting for review (#7897), web's", () => {
    it("shows its row, with how many wait, only to an approver", async () => {
      await draw(<ServiceReviewRow />);
      expect(said()).toContain("Waiting for review");
      expect(said()).toContain("1 entry");
      act(() => tree!.unmount());
      state.permissions = ["service:log"];
      await draw(<ServiceReviewRow />);
      expect(said()).not.toContain("Waiting for review");
    });

    it("approves someone else's waiting hours, never lists the viewer's own, and asks before Reject", async () => {
      state.review.mockResolvedValue({});
      await draw(<ServiceReviewScreen />);
      expect(said()).toContain("Park cleanup");
      const rows = tree!.root.findAll(
        (node) =>
          typeof node.type !== "string" &&
          Array.isArray(node.props.menu) &&
          "title" in node.props,
      );
      // One entry (a row draws its frame with the same props inside it).
      expect(new Set(rows.map((node) => node.props.title)).size).toBe(1);
      expect(said()).not.toContain("Me");
      await act(async () => {
        await (button("Approve").props.onPress as () => Promise<void>)();
      });
      expect(state.review).toHaveBeenCalledWith({
        id: "e3",
        body: { status: "APPROVED" },
      });
      const menu = rows[0]!.props.menu as {
        label: string;
        onSelect: () => void;
      }[];
      const reject = menu.find((entry) => entry.label === "Reject")!;
      await act(async () => reject.onSelect());
      expect(said()).toContain('Reject "Park cleanup"?');
      expect(state.review).toHaveBeenCalledTimes(1);
    });
  });

  describe("Service history", () => {
    it("shows its row only to an approver", async () => {
      state.permissions = ["service:log"];
      await draw(<ServiceHistoryRow />);
      expect(said()).not.toContain("Service history");
    });

    it("lists reviewed entries and opens proof outside the app", async () => {
      state.proof.mockResolvedValue({ url: "https://storage.example/proof" });
      await draw(<ServiceHistoryScreen />);
      expect(said()).toContain("Alex Rivera");
      expect(said()).not.toContain("Jordan Park");
      expect(said()).toContain("2 points");
      await act(async () => (row("Alex Rivera").props.onOpen as () => void)());
      expect(state.proof).toHaveBeenCalledWith("e1");
      expect(Linking.openURL).toHaveBeenCalledWith(
        "https://storage.example/proof",
      );
    });

    it("says when proof doesn't open", async () => {
      state.proof.mockRejectedValue(new TypeError("Failed to fetch"));
      await draw(<ServiceHistoryScreen />);
      await act(async () => (row("Alex Rivera").props.onOpen as () => void)());
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "The proof didn't open. No connection.",
        }),
      );
    });

    it("says empty and failed", async () => {
      state.entries = [];
      await draw(<ServiceHistoryScreen />);
      expect(said()).toContain("Nothing reviewed yet.");
      act(() => tree?.unmount());
      state.entries = undefined;
      state.entriesFailed = true;
      await draw(<ServiceHistoryScreen />);
      expect(said()).toContain("Couldn't load the chapter's service hours.");
    });
  });

  describe("Study zones", () => {
    it("counts the zones on its row", async () => {
      await draw(<StudyZonesRow />);
      expect(said()).toContain("1 zone");
    });

    it("lists each zone and says drawing is on the web", async () => {
      await draw(<StudyZonesScreen />);
      expect(said()).toContain("Main library");
      expect(said()).toContain("1 point every 30 minutes · 15 minute minimum");
      expect(said()).toContain("Drawing a zone is on the web.");
    });

    it("turns a zone off", async () => {
      state.update.mockResolvedValue({});
      await draw(<StudyZonesScreen />);
      const toggle = withProps(
        (props) =>
          props.label === "Main library: On" && "onCheckedChange" in props,
      );
      await act(async () =>
        (toggle.props.onCheckedChange as (next: boolean) => void)(false),
      );
      expect(state.update).toHaveBeenCalledWith({
        id: "z1",
        body: { is_active: false },
      });
    });

    it("renames a zone", async () => {
      state.update.mockResolvedValue({});
      await draw(<StudyZonesScreen />);
      await act(async () => (row("Main library").props.onOpen as () => void)());
      const name = withProps(
        (props) => props.value === "Main library" && "onChangeText" in props,
      );
      await act(async () =>
        (name.props.onChangeText as (value: string) => void)("Science library"),
      );
      await act(async () => (button("Save").props.onPress as () => void)());
      expect(state.update).toHaveBeenCalledWith({
        id: "z1",
        body: { name: "Science library" },
      });
    });

    it("deletes a zone only after asking", async () => {
      state.remove.mockResolvedValue({});
      await draw(<StudyZonesScreen />);
      await act(async () => (row("Main library").props.onOpen as () => void)());
      await act(async () =>
        (button("Delete zone").props.onPress as () => void)(),
      );
      expect(state.remove).not.toHaveBeenCalled();
      await act(async () => (button("Delete").props.onPress as () => void)());
      expect(state.remove).toHaveBeenCalledWith("z1");
    });

    it("holds the switch while writes can't be made", async () => {
      state.hold = "You're offline";
      await draw(<StudyZonesScreen />);
      const toggle = withProps(
        (props) =>
          props.label === "Main library: On" && "onCheckedChange" in props,
      );
      expect(toggle.props.disabled).toBe(true);
    });

    it("shows a role that can't manage zones the zones as facts, and a failed read", async () => {
      state.permissions = ["members:view"];
      await draw(<StudyZonesScreen />);
      expect(said()).toContain("View only");
      expect(said()).toContain("Main library");
      expect(said()).not.toContain("Your role can't manage study zones.");
      expect(row("Main library").props.onOpen).toBeUndefined();
      // No live switch for a reader: the On or Off is a fact.
      expect(
        tree!.root.findAll(
          (node) =>
            typeof node.type !== "string" &&
            "onCheckedChange" in (node.props as Record<string, unknown>),
        ),
      ).toHaveLength(0);
      act(() => tree?.unmount());
      state.permissions = ["*"];
      state.zones = undefined;
      state.zonesFailed = true;
      await draw(<StudyZonesScreen />);
      expect(said()).toContain("Couldn't load the study zones.");
    });
  });
});
