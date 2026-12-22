import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";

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
  create: vi.fn(),
  remove: vi.fn(),
  review: vi.fn(),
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

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock("../download", () => ({ downloadBlob }));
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
  useReviewServiceEntry: () => ({
    mutateAsync: state.review,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-study", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGeofences: () => query(state.zones, state.zonesFailed),
  useUpdateGeofence: () => ({ mutateAsync: state.update, isPending: false }),
  useCreateGeofence: () => ({ mutateAsync: state.create, isPending: false }),
  useDeleteGeofence: () => ({ mutateAsync: state.remove, isPending: false }),
}));

// No network in a test: the campus lookup and place search answer nothing
// unless a test says otherwise.
const searchPlaces = vi.hoisted(() => vi.fn());
vi.mock("@repo/hooks/map-provider", () => ({
  MAP_STYLE_URL: "about:blank",
  searchPlaces,
}));

// MapLibre needs WebGL, which jsdom has none of. The stand-in draws what the
// real map lets an officer do: drop the pin, or click three corners.
vi.mock("./zone-map", () => ({
  ZoneMap: ({
    draft,
    onChange,
  }: {
    draft: import("@repo/validation").ZoneDraft;
    onChange: (next: import("@repo/validation").ZoneDraft) => void;
  }) => (
    <div data-testid="zone-map">
      <button
        type="button"
        onClick={() =>
          onChange(
            draft.mode === "circle"
              ? { ...draft, center: { lat: 42.7298, lng: -73.6826 } }
              : {
                  ...draft,
                  points: [
                    { lat: 30.286, lng: -97.74 },
                    { lat: 30.287, lng: -97.74 },
                    { lat: 30.287, lng: -97.739 },
                  ],
                },
          )
        }
      >
        Draw on map
      </button>
    </div>
  ),
}));

import {
  PointsLedgerRow,
  PointsLedgerView,
  ServiceHistoryRow,
  ServiceHistoryView,
  ServiceReviewRow,
  ServiceReviewView,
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
    {
      id: "e3",
      user_id: "u2",
      date: "2026-11-25",
      status: "PENDING",
      duration_minutes: 90,
      description: "Park cleanup",
      proof_path: "proof/e3.jpg",
    },
    // The viewer's own waiting entry: never theirs to review.
    { id: "e4", user_id: "me", date: "2026-11-24", status: "PENDING" },
  ];
  state.entriesFailed = false;
  state.zones = [library];
  state.zonesFailed = false;
  state.hold = null;
  for (const mock of [
    state.adjust,
    state.proof,
    state.update,
    state.create,
    state.remove,
    state.transactionsCall,
    state.review,
    toast,
    searchPlaces,
  ]) {
    mock.mockReset();
  }
  searchPlaces.mockResolvedValue([]);
  dropAllKeptDrafts();
});

describe("Points ledger", () => {
  it("exports the rows on screen as CSV in today's columns (#7897)", async () => {
    render(<PointsLedgerView />);
    await userEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = downloadBlob.mock.calls[0]! as [Blob, string];
    expect(name).toMatch(/^frapp-points-ledger-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = await blob.text();
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines[0]).toBe("Member,Amount,Category,Reason,Flagged,Time");
    expect(lines[1]).toMatch(/^Alex Rivera,-5,Fine,Missed chapter,Yes,/);
    expect(lines).toHaveLength(3);
  });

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
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "+10 points recorded." }),
    );
  });

  it("closes Adjust points on Escape when untouched and asks before discarding a typed reason", async () => {
    render(<PointsLedgerView />);
    await userEvent.click(
      screen.getByRole("button", { name: /Adjust points/ }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: /Adjust points/ }),
    );
    await userEvent.type(
      within(screen.getByRole("dialog")).getByLabelText("Reason"),
      "Hosted the rush event",
    );
    await userEvent.keyboard("{Escape}");
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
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

describe("Waiting for review (#7897)", () => {
  it("shows its row, with how many wait, only to an approver", () => {
    render(<ServiceReviewRow onOpen={vi.fn()} />);
    expect(screen.getByText("Waiting for review")).toBeInTheDocument();
    expect(screen.getByText("1 entry")).toBeInTheDocument();
  });

  it("draws nothing for a member who can't approve", () => {
    state.permissions = ["service:log", "members:view"];
    const { container } = render(<ServiceReviewRow onOpen={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    render(<ServiceReviewView />);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("lists someone else's waiting hours, never the viewer's own, and approves", async () => {
    state.review.mockResolvedValue({});
    render(<ServiceReviewView />);
    expect(screen.getByText("Jordan Park")).toBeInTheDocument();
    expect(screen.getByText(/Park cleanup/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(state.review).toHaveBeenCalledWith({
      id: "e3",
      body: { status: "APPROVED" },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Entry approved. Points are awarded at the chapter's rate.",
      }),
    );
  });

  it("keeps Reject in the row's ⋯, asks first, and sends an optional comment", async () => {
    state.review.mockResolvedValue({});
    render(<ServiceReviewView />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Jordan Park's hours" }),
    );
    expect(
      screen.getByRole("menuitem", { name: /View proof/ }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: /Reject/ }));
    expect(state.review).not.toHaveBeenCalled();
    const ask = screen.getByRole("dialog", { name: 'Reject "Park cleanup"?' });
    // The comment is optional: Reject entry sends with none.
    await userEvent.click(
      within(ask).getByRole("button", { name: "Reject entry" }),
    );
    expect(state.review).toHaveBeenCalledWith({
      id: "e3",
      body: { status: "REJECTED", review_comment: undefined },
    });
  });

  it("sends the comment typed for the member, and says when a reject is refused", async () => {
    state.review.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<ServiceReviewView />);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Jordan Park's hours" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: /Reject/ }));
    const ask = screen.getByRole("dialog", { name: 'Reject "Park cleanup"?' });
    await userEvent.type(
      within(ask).getByRole("textbox"),
      "  No photo of the site  ",
    );
    await userEvent.click(
      within(ask).getByRole("button", { name: "Reject entry" }),
    );
    expect(state.review).toHaveBeenCalledWith({
      id: "e3",
      body: { status: "REJECTED", review_comment: "No photo of the site" },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: expect.stringMatching(/^Couldn't reject the entry\./),
      }),
    );
    expect(ask).toBeInTheDocument();
  });

  it("says when nothing waits", () => {
    state.entries = [];
    render(<ServiceReviewView />);
    expect(
      screen.getByText("Nothing is waiting for review."),
    ).toBeInTheDocument();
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
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "The proof didn't open.",
      }),
    );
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

  it("lists each zone with what it earns", () => {
    render(<StudyZonesView />);
    expect(screen.getByText("Main library")).toBeInTheDocument();
    expect(
      screen.getByText("1 point every 30 minutes · 15 minute minimum"),
    ).toBeInTheDocument();
  });

  it("turns a zone off, and back on when it fails", async () => {
    state.update.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<StudyZonesView />);
    await userEvent.click(screen.getByRole("switch"));
    expect(state.update).toHaveBeenCalledWith({
      id: "z1",
      body: { is_active: false },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't turn Main library off. No connection.",
      }),
    );
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("draws a new zone on the map and creates it", async () => {
    state.create.mockResolvedValue({});
    render(<StudyZonesView />);
    await userEvent.click(screen.getByRole("button", { name: /New zone/ }));
    const form = screen.getByRole("form", { name: "New study zone" });
    await userEvent.type(within(form).getByLabelText("Name"), "Folsom");
    // Nothing drawn yet: the save says what's missing instead of sending.
    const create = within(form).getByRole("button", { name: "Create zone" });
    expect(create).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(await screen.findByText("Draw on map"));
    await userEvent.click(create);
    expect(state.create).toHaveBeenCalledWith({
      name: "Folsom",
      is_active: true,
      points_per_interval: 1,
      minutes_per_point: 30,
      min_session_minutes: 15,
      pause_grace_minutes: 5,
      circle: { lat: 42.7298, lng: -73.6826, radius_m: 75 },
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Members can study at Folsom now.",
      }),
    );
    // Back on the list.
    expect(await screen.findByRole("switch")).toBeInTheDocument();
  });

  it("names a new zone after the place picked from search", async () => {
    searchPlaces.mockResolvedValue([
      {
        id: "w1",
        name: "Folsom Library",
        detail: "Troy, New York",
        lat: 42.73,
        lng: -73.68,
      },
    ]);
    render(<StudyZonesView item="new" />);
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Find a building or address" }),
      "Folsom",
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /Folsom Library/ }),
    );
    expect(screen.getByLabelText("Name")).toHaveValue("Folsom Library");
    expect(
      screen.getByText("Drag the pin to move it, or the white dot to resize."),
    ).toBeInTheDocument();
  });

  it("edits a zone's name, rate and outline in one save", async () => {
    state.update.mockResolvedValue({});
    render(<StudyZonesView />);
    await userEvent.click(screen.getByText("Main library"));
    const form = screen.getByRole("form", { name: "Edit Main library" });
    const name = within(form).getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Science library");
    const every = within(form).getByLabelText(/^Every/);
    await userEvent.clear(every);
    await userEvent.type(every, "60");
    await userEvent.click(within(form).getByRole("radio", { name: "Outline" }));
    await userEvent.click(await screen.findByText("Draw on map"));
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(state.update).toHaveBeenCalledWith({
      id: "z1",
      body: {
        name: "Science library",
        minutes_per_point: 60,
        coordinates: [
          { lat: 30.286, lng: -97.74 },
          { lat: 30.287, lng: -97.74 },
          { lat: 30.287, lng: -97.739 },
        ],
      },
    });
  });

  it("keeps an edit left mid-way, and reopens on it with Discard (#7841)", async () => {
    render(<StudyZonesView />);
    await userEvent.click(screen.getByText("Main library"));
    const name = screen.getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Science library");
    // Back to the list, not Cancel: the draft stays.
    await userEvent.click(screen.getByRole("button", { name: "Study zones" }));
    await userEvent.click(screen.getByText("Main library"));
    expect(screen.getByLabelText("Name")).toHaveValue("Science library");
    expect(screen.getByText("Draft restored")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Main library");
    expect(screen.queryByText("Draft restored")).not.toBeInTheDocument();
    // Discarded: nothing comes back next time either.
    await userEvent.click(screen.getByRole("button", { name: "Study zones" }));
    await userEvent.click(screen.getByText("Main library"));
    expect(screen.getByLabelText("Name")).toHaveValue("Main library");
    expect(screen.queryByText("Draft restored")).not.toBeInTheDocument();
  });

  it("keeps a new zone left mid-way, even past the page (#7841)", async () => {
    const first = render(<StudyZonesView />);
    await userEvent.click(screen.getByRole("button", { name: /New zone/ }));
    await userEvent.type(screen.getByLabelText("Name"), "Folsom");
    // Leaving the page altogether.
    first.unmount();
    render(<StudyZonesView />);
    await userEvent.click(screen.getByRole("button", { name: /New zone/ }));
    expect(screen.getByLabelText("Name")).toHaveValue("Folsom");
    expect(screen.getByText("Draft restored")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();
  });

  it("keeps nothing after Cancel, or after a save (#7841)", async () => {
    state.update.mockResolvedValue({});
    render(<StudyZonesView />);
    await userEvent.click(screen.getByText("Main library"));
    await userEvent.type(screen.getByLabelText("Name"), " annex");
    // Cancel asks before it throws the typing away; Keep editing keeps it.
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Keep editing" }),
    );
    expect(screen.getByLabelText("Name")).toHaveValue("Main library annex");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Discard" }),
    );
    await userEvent.click(screen.getByText("Main library"));
    expect(screen.getByLabelText("Name")).toHaveValue("Main library");
    expect(screen.queryByText("Draft restored")).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Name"), " annex");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(state.update).toHaveBeenCalled();
    await userEvent.click(await screen.findByText("Main library"));
    expect(screen.getByLabelText("Name")).toHaveValue("Main library");
    expect(screen.queryByText("Draft restored")).not.toBeInTheDocument();
  });

  it("holds the draft while a save is in flight, so leaving can't bring it back (#7841)", async () => {
    let finish: (value: unknown) => void = () => {};
    state.update.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<StudyZonesView />);
    await userEvent.click(screen.getByText("Main library"));
    await userEvent.type(screen.getByLabelText("Name"), " annex");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    // Away and back while the save is still being sent.
    await userEvent.click(screen.getByRole("button", { name: "Study zones" }));
    await userEvent.click(screen.getByText("Main library"));
    expect(screen.queryByText("Draft restored")).not.toBeInTheDocument();
    await act(async () => finish({}));
  });

  it("keeps the draft when a save fails (#7841)", async () => {
    state.update.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<StudyZonesView />);
    await userEvent.click(screen.getByText("Main library"));
    await userEvent.type(screen.getByLabelText("Name"), " annex");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(state.update).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Study zones" }));
    await userEvent.click(screen.getByText("Main library"));
    expect(screen.getByLabelText("Name")).toHaveValue("Main library annex");
    expect(screen.getByText("Draft restored")).toBeInTheDocument();
  });

  it("opens straight to a zone's editor from the address, or says it's gone", async () => {
    const { unmount } = render(<StudyZonesView item="z1" />);
    expect(
      screen.getByRole("form", { name: "Edit Main library" }),
    ).toBeInTheDocument();
    expect(await screen.findByTestId("zone-map")).toBeInTheDocument();
    unmount();
    render(<StudyZonesView item="z9" />);
    expect(screen.getByText(/isn't here any more/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Study zones" }));
    expect(screen.getByText("Main library")).toBeInTheDocument();
  });

  it("deletes a zone only after asking", async () => {
    state.remove.mockResolvedValue({});
    render(<StudyZonesView item="z1" />);
    await userEvent.click(screen.getByRole("button", { name: "Delete zone" }));
    expect(state.remove).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.remove).toHaveBeenCalledWith("z1");
  });

  it("holds the switch and New zone while writes can't be made", () => {
    state.hold = "You're offline";
    render(<StudyZonesView />);
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(screen.getByRole("button", { name: /New zone/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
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
  });

  it("shows a role that can't manage zones the zones as facts (#2571)", () => {
    state.permissions = ["members:view"];
    const first = render(<StudyZonesView />);
    expect(
      screen.getByRole("button", { name: "View only. Locked for your role" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Main library")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /New zone/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Your role can't manage study zones."),
    ).toBeNull();
    first.unmount();
    state.permissions = [];
    render(<StudyZonesView />);
    expect(
      screen.getByRole("button", { name: "View only. Locked for your role" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Main library")).not.toBeInTheDocument();
  });
});
