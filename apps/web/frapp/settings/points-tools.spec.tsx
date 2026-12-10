import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  vocabulary: {} as Record<string, string>,
  transactions: [] as unknown[] | undefined,
  transactionsFailed: false,
  transactionsCall: vi.fn(),
  configKnown: true,
  members: [] as unknown[],
  entries: [] as unknown[] | undefined,
  entriesFailed: false,
  zones: [] as unknown[] | undefined,
  zonesFailed: false,
  adjust: vi.fn(),
  proof: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  hold: null as string | null,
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

vi.mock("../ui/toast", () => ({ toast }));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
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
  useOrgConfig: () =>
    state.configKnown
      ? {
          data: {
            points: {
              anomaly_threshold: 50,
              adjustment_rate_limit_per_hour: 20,
            },
          },
          isSuccess: true,
        }
      : { data: undefined, isSuccess: false },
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
}));
vi.mock("@repo/hooks/use-study", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGeofences: () => query(state.zones, state.zonesFailed),
  useUpdateGeofence: () => ({ mutateAsync: state.update, isPending: false }),
  useDeleteGeofence: () => ({ mutateAsync: state.remove, isPending: false }),
}));

import {
  PointsLedgerRow,
  PointsLedgerView,
  ServiceHistoryRow,
  ServiceHistoryView,
  StudyZonesRow,
  StudyZonesView,
} from "./points-tools";

const library = {
  id: "z1",
  name: "Main library",
  is_active: true,
  points_per_interval: 1,
  minutes_per_point: 30,
  min_session_minutes: 15,
  pause_grace_minutes: 5,
};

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
  state.configKnown = true;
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
      description: "Food bank",
      proof_path: "proof/e1.jpg",
      awarded_points: 2,
    },
    {
      id: "e2",
      user_id: "u2",
      date: "2026-11-10",
      status: "REJECTED",
      duration_minutes: 30,
      review_comment: "No proof",
    },
    { id: "e3", user_id: "u2", date: "2026-11-25", status: "PENDING" },
  ];
  state.entriesFailed = false;
  state.zones = [library];
  state.zonesFailed = false;
  state.hold = null;
  for (const mock of [
    state.adjust,
    state.proof,
    state.update,
    state.remove,
    state.transactionsCall,
    toast,
  ]) {
    mock.mockReset();
  }
});

describe("Points ledger", () => {
  it("shows its row only to a role that sees the ledger", () => {
    const { rerender } = render(<PointsLedgerRow onOpen={vi.fn()} />);
    expect(screen.getByText("Points ledger")).toBeInTheDocument();
    state.permissions = ["members:view"];
    rerender(<PointsLedgerRow onOpen={vi.fn()} />);
    expect(screen.queryByText("Points ledger")).toBeNull();
  });

  it("names the ledger in the chapter's word", () => {
    state.vocabulary = { point: "merit", points: "merits" };
    render(<PointsLedgerRow onOpen={vi.fn()} />);
    expect(screen.getByText("Merits ledger")).toBeInTheDocument();
  });

  it("lists every transaction with its limits and flags", () => {
    render(<PointsLedgerView />);
    expect(screen.getByText(/Flags at ±50 points/)).toBeInTheDocument();
    expect(screen.getByText("Alex Rivera")).toBeInTheDocument();
    expect(screen.getByText("-5")).toBeInTheDocument();
    expect(screen.getByText("+10")).toBeInTheDocument();
    expect(screen.getByText("Flagged")).toBeInTheDocument();
  });

  it("states no limit it can't read", () => {
    state.configKnown = false;
    render(<PointsLedgerView />);
    expect(screen.queryByText(/Flags at/)).toBeNull();
  });

  it("filters by what is flagged", async () => {
    render(<PointsLedgerView />);
    await userEvent.click(screen.getByRole("button", { name: /Show/ }));
    await userEvent.click(screen.getByRole("option", { name: "Flagged only" }));
    expect(state.transactionsCall).toHaveBeenLastCalledWith(
      expect.objectContaining({ flagged: true }),
    );
  });

  it("says when nothing has been recorded", () => {
    state.transactions = [];
    render(<PointsLedgerView />);
    expect(
      screen.getByText("No points have been recorded yet."),
    ).toBeInTheDocument();
  });

  it("offers a retry when the ledger fails", () => {
    state.transactions = undefined;
    state.transactionsFailed = true;
    render(<PointsLedgerView />);
    expect(screen.getByText("Couldn't load the ledger.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("adjusts a member's points", async () => {
    state.adjust.mockResolvedValue({});
    render(<PointsLedgerView />);
    await userEvent.click(
      screen.getByRole("button", { name: /Adjust points/ }),
    );
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: /Member/ }),
    );
    await userEvent.click(screen.getByRole("option", { name: "Alex Rivera" }));
    await userEvent.type(
      within(dialog).getByLabelText("Reason"),
      "Hosted the rush event",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Submit adjustment" }),
    );
    expect(state.adjust).toHaveBeenCalledWith({
      target_user_id: "u1",
      amount: 10,
      category: "MANUAL",
      reason: "Hosted the rush event",
    });
    expect(toast).toHaveBeenCalledWith({ line: "+10 points recorded." });
  });

  it("holds an adjustment with no reason, and says a refusal", async () => {
    state.adjust.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<PointsLedgerView />);
    await userEvent.click(
      screen.getByRole("button", { name: /Adjust points/ }),
    );
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: /Member/ }),
    );
    await userEvent.click(screen.getByRole("option", { name: "Alex Rivera" }));
    const submit = within(dialog).getByRole("button", {
      name: "Submit adjustment",
    });
    await userEvent.click(submit);
    expect(state.adjust).not.toHaveBeenCalled();
    await userEvent.type(
      within(dialog).getByLabelText("Reason"),
      "Late dues fine",
    );
    await userEvent.click(submit);
    expect(toast).toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("holds Adjust while writes can't be made", async () => {
    state.hold = "You're offline";
    render(<PointsLedgerView />);
    await userEvent.click(
      screen.getByRole("button", { name: /Adjust points/ }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers no Adjust to a role that only reads", () => {
    state.permissions = ["points:view_all"];
    render(<PointsLedgerView />);
    expect(screen.queryByRole("button", { name: /Adjust points/ })).toBeNull();
  });
});

describe("Service history", () => {
  it("shows its row only to an approver", () => {
    state.permissions = ["service:log"];
    render(<ServiceHistoryRow onOpen={vi.fn()} />);
    expect(screen.queryByText("Service history")).toBeNull();
  });

  it("lists the reviewed entries, not the waiting ones", () => {
    render(<ServiceHistoryView />);
    expect(screen.getByText("Alex Rivera")).toBeInTheDocument();
    expect(screen.getByText(/Reviewer note: No proof/)).toBeInTheDocument();
    expect(screen.getByText(/2 points/)).toBeInTheDocument();
    expect(screen.getByText("2 entries")).toBeInTheDocument();
  });

  it("opens proof in a new tab through a fresh link", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    state.proof.mockResolvedValue({ url: "https://storage.example/proof" });
    render(<ServiceHistoryView />);
    await userEvent.click(screen.getByRole("button", { name: /View proof/ }));
    expect(state.proof).toHaveBeenCalledWith("e1");
    expect(open).toHaveBeenCalledWith(
      "https://storage.example/proof",
      "_blank",
      "noopener,noreferrer",
    );
    open.mockRestore();
  });

  it("says when proof doesn't open", async () => {
    state.proof.mockResolvedValue({});
    render(<ServiceHistoryView />);
    await userEvent.click(screen.getByRole("button", { name: /View proof/ }));
    expect(toast).toHaveBeenCalledWith({
      line: "The proof didn't open. Try again in a moment.",
    });
  });

  it("says when nothing is reviewed, and when it fails", () => {
    state.entries = [];
    const { unmount } = render(<ServiceHistoryView />);
    expect(screen.getByText("Nothing reviewed yet.")).toBeInTheDocument();
    unmount();
    state.entries = undefined;
    state.entriesFailed = true;
    render(<ServiceHistoryView />);
    expect(
      screen.getByText("Couldn't load the chapter's service hours."),
    ).toBeInTheDocument();
  });
});

describe("Study zones", () => {
  it("counts the zones on its row", () => {
    render(<StudyZonesRow onOpen={vi.fn()} />);
    expect(screen.getByText("1 zone")).toBeInTheDocument();
  });

  it("lists each zone with what it earns, and New zone opens today's map", () => {
    render(<StudyZonesView />);
    expect(screen.getByText("Main library")).toBeInTheDocument();
    expect(
      screen.getByText("1 point every 30 minutes · 15 minute minimum"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /New zone/ })).toHaveAttribute(
      "href",
      "/settings?tab=geofences&page=study-zones&setting=study-zones&zone=new",
    );
  });

  it("turns a zone off, and back on when it fails", async () => {
    state.update.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<StudyZonesView />);
    await userEvent.click(screen.getByRole("switch"));
    expect(state.update).toHaveBeenCalledWith({
      id: "z1",
      body: { is_active: false },
    });
    expect(toast).toHaveBeenCalledWith({
      line: "Couldn't turn Main library off. Try again in a moment.",
    });
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("renames a zone and changes its rate", async () => {
    state.update.mockResolvedValue({});
    render(<StudyZonesView />);
    await userEvent.click(screen.getByText("Main library"));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Science library");
    const every = within(dialog).getByLabelText(/^Every \(/);
    await userEvent.clear(every);
    await userEvent.type(every, "60");
    expect(
      within(dialog).getByRole("link", { name: "Edit outline" }),
    ).toHaveAttribute("href", expect.stringContaining("&zone=z1"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "z1",
      body: { name: "Science library", minutes_per_point: 60 },
    });
  });

  it("deletes a zone only after asking", async () => {
    state.remove.mockResolvedValue({});
    render(<StudyZonesView />);
    await userEvent.click(screen.getByText("Main library"));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete zone" }),
    );
    expect(state.remove).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.remove).toHaveBeenCalledWith("z1");
  });

  it("holds the switch while writes can't be made", () => {
    state.hold = "You're offline";
    render(<StudyZonesView />);
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(screen.queryByRole("link", { name: /New zone/ })).toBeNull();
  });

  it("says empty, failed, and a role that can't manage zones", () => {
    state.zones = [];
    const first = render(<StudyZonesView />);
    expect(screen.getByText(/No study zones yet/)).toBeInTheDocument();
    first.unmount();
    state.zones = undefined;
    state.zonesFailed = true;
    const second = render(<StudyZonesView />);
    expect(
      screen.getByText("Couldn't load the study zones."),
    ).toBeInTheDocument();
    second.unmount();
    state.permissions = ["members:view"];
    render(<StudyZonesView />);
    expect(
      screen.getByText("Your role can't manage study zones."),
    ).toBeInTheDocument();
  });
});
