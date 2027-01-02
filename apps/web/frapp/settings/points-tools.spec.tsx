import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";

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
  adjust: vi.fn(),
  proof: vi.fn(),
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

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock("../download", () => ({ downloadBlob }));
// Its pages are drawn by their own spec.
vi.mock("../resources/file-view", () => ({
  PdfFile: ({ url }: { url: string }) => <p>{url}</p>,
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: permissions,
  usePermissionList: () => state.permissions,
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
import {
  PointsLedgerRow,
  PointsLedgerView,
  ServiceHistoryRow,
  ServiceHistoryView,
  ServiceReviewRow,
  ServiceReviewView,
} from "./points-tools";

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
  state.hold = null;
  for (const mock of [
    state.adjust,
    state.proof,
    state.transactionsCall,
    state.review,
    toast,
  ]) {
    mock.mockReset();
  }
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
      screen.getByText(EMPTY_PLACES.pointsHistory.line),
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
    expect(screen.getByText(EMPTY_PLACES.reviews.line)).toBeInTheDocument();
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

  it("opens proof large over the page through a fresh link", async () => {
    state.proof.mockResolvedValue({
      url: "https://storage.example/proof.jpg?token=1",
    });
    render(<ServiceHistoryView />);
    await userEvent.click(screen.getByRole("button", { name: /View proof/ }));
    expect(state.proof).toHaveBeenCalledWith("e1");
    const viewer = await screen.findByRole("dialog");
    expect(within(viewer).getByRole("img")).toHaveAttribute(
      "src",
      "https://storage.example/proof.jpg?token=1",
    );
    await userEvent.click(
      within(viewer).getByRole("button", { name: "Close" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens a PDF's pages the same way", async () => {
    state.proof.mockResolvedValue({
      url: "https://storage.example/proof.pdf?token=1",
    });
    render(<ServiceHistoryView />);
    await userEvent.click(screen.getByRole("button", { name: /View proof/ }));
    const viewer = await screen.findByRole("dialog");
    expect(
      within(viewer).getByText("https://storage.example/proof.pdf?token=1"),
    ).toBeInTheDocument();
    await userEvent.click(
      within(viewer).getByRole("button", { name: "Close" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  const downloadOpenProof = async (url: string) => {
    state.proof.mockResolvedValueOnce({ url });
    render(<ServiceHistoryView />);
    await userEvent.click(screen.getByRole("button", { name: /View proof/ }));
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Download",
      }),
    );
  };

  it.each([
    ["jpg", "image/jpeg"],
    ["pdf", "application/pdf"],
  ])(
    "downloads a %s proof by a link signed as Download is pressed",
    async (extension, type) => {
      const link = `https://storage.example/proof.${extension}`;
      const fetched = vi.fn(async (url: string) =>
        url === `${link}?token=2`
          ? { ok: true, blob: async () => new Blob(["x"], { type }) }
          : { ok: false, status: 400 },
      );
      vi.stubGlobal("fetch", fetched);
      downloadBlob.mockClear();
      toast.mockClear();
      state.proof.mockResolvedValue({ url: `${link}?token=2` });
      await downloadOpenProof(`${link}?token=1`);
      await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
      expect(downloadBlob.mock.calls[0]![1]).toMatch(/^proof\.(jpe?g|pdf)$/);
      expect(toast).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    },
  );

  it("says so when the proof can't be downloaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 400 })),
    );
    downloadBlob.mockClear();
    toast.mockClear();
    state.proof.mockRejectedValue(new Error("down"));
    await downloadOpenProof("https://storage.example/proof.jpg?token=1");
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Couldn't download the file" }),
      ),
    );
    expect(downloadBlob).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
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
    expect(screen.getByText(EMPTY_PLACES.records.line)).toBeInTheDocument();
    unmount();
    state.entries = undefined;
    state.entriesFailed = true;
    render(<ServiceHistoryView />);
    expect(
      screen.getByText("Couldn't load the chapter's service hours."),
    ).toBeInTheDocument();
  });
});
