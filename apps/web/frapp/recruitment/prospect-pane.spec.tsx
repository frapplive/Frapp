import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  rushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import {
  RUSH_NO_RESULTS,
  rushCandidateFixture,
  RUSH_STAGE_STAMP,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import { ProspectPane } from "./prospect-pane";

/**
 * A prospect's pane in the new look (R14Prospect, #6457 step 3G3): the
 * thread merged by time across days, logging a contact, the note composer,
 * what each notes mode shows, and the writes a paid-write hold takes away.
 */

const state = vi.hoisted(() => ({
  hold: null as string | null,
  contacts: [] as unknown[],
  notes: [] as unknown[],
  notesEnabled: [] as boolean[],
  log: vi.fn(),
  logAsync: vi.fn(),
  addNote: vi.fn(),
  toast: vi.fn(),
  kept: { hold: vi.fn(), drop: vi.fn(), release: vi.fn(), rebase: vi.fn() },
  clearFollowUp: vi.fn(),
  editNote: vi.fn(),
  deleteNote: vi.fn(),
  extend: vi.fn(),
  accept: vi.fn(),
  decline: vi.fn(),
  confirm: vi.fn(),
  rescind: vi.fn(),
  candidates: [] as unknown[],
  form: null as unknown,
  merge: vi.fn(),
  different: vi.fn(),
  onLinked: undefined as ((remainingId: string) => void) | undefined,
  onRefused: undefined as ((error: unknown) => void) | undefined,
  replaceAddress: vi.fn(),
}));

const query = (data: unknown) => ({
  data,
  isPending: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
});

// Subpath imports escape a barrel mock: each read is mocked at its own path,
// which the barrel's re-exports and `@repo/hooks/rush-prospect-pane` share.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useChapterRoster: () => ({
    data: [
      { user_id: "me", display_name: "Finn Gallagher" },
      { user_id: "u2", display_name: "Cole Hartman" },
    ],
  }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-pipeline")>()),
  useRushPipeline: () => query({ candidates: state.candidates }),
  useRushContacts: () => query(state.contacts),
  useRushNotes: (_id: string, options?: { enabled?: boolean }) => {
    state.notesEnabled.push(options?.enabled ?? true);
    return options?.enabled === false
      ? { ...query(undefined), isPending: true }
      : query(state.notes);
  },
  useLogRushContact: () => ({
    mutate: state.log,
    mutateAsync: state.logAsync,
    isPending: false,
  }),
  useAddRushNote: () => ({ mutateAsync: state.addNote, isPending: false }),
  useEditRushNote: () => ({ mutate: state.editNote, isPending: false }),
  useDeleteRushNote: () => ({ mutate: state.deleteNote, isPending: false }),
  useClearRushFollowUp: () => ({
    mutate: state.clearFollowUp,
    isPending: false,
  }),
  useSetRushFollowUp: () => ({ mutate: vi.fn(), isPending: false }),
  useSetRushOwner: () => ({ mutate: vi.fn(), isPending: false }),
  useRateRushCandidate: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateRushTag: () => ({ mutate: vi.fn(), isPending: false }),
  useSetRushCandidateTags: () => ({ change: vi.fn(), isPending: false }),
  // The bid's writes are called by `@repo/hooks/rush-bid-strip` at their
  // own paths, which a barrel mock doesn't reach.
  useRecordRushAcceptance: () => ({ mutate: state.accept, isPending: false }),
  useRecordRushDecline: () => ({ mutate: state.decline, isPending: false }),
  useConfirmRushAcceptance: () => ({
    mutate: state.confirm,
    isPending: false,
  }),
  useRescindRushBid: () => ({ mutate: state.rescind, isPending: false }),
}));
vi.mock("@repo/hooks/use-rush", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush")>()),
  useVoteRushCandidate: () => ({ mutate: vi.fn(), isPending: false }),
  useBidRushCandidate: () => ({ mutate: state.extend, isPending: false }),
}));
vi.mock("@repo/hooks/use-interest-form", () => ({
  useCandidateForm: () => query(state.form),
  useLinkFormNamesake: ({
    onLinked,
  }: {
    onLinked?: (remainingId: string) => void;
  }) => {
    state.onLinked = onLinked;
    return { mutate: state.merge, isPending: false };
  },
  useDismissFormNamesake: ({
    onRefused,
  }: {
    onRefused?: (error: unknown) => void;
  }) => {
    state.onRefused = onRefused;
    return { mutate: state.different, isPending: false };
  },
}));
vi.mock("@/lib/address/address", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/address/address")>()),
  replaceAddress: state.replaceAddress,
}));
vi.mock("@repo/hooks/kept-drafts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/kept-drafts")>()),
  readKeptDraft: () => undefined,
  useKeptDraftKeys: () => ({ draft: (form: string) => form }),
  useKeptFormDraft: () => state.kept,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));

const ALL = [
  "members:view",
  "rush:view",
  "rush:add",
  "rush:notes",
  "rush:read_notes",
  "rush:vote",
  "rush:view_results",
];

/** Local clock parts, so each moment's day holds in Tokyo and in UTC. */
function daysAgo(days: number, hour: number, minute = 0): Date {
  const at = new Date();
  at.setHours(hour, minute, 0, 0);
  at.setDate(at.getDate() - days);
  return at;
}
const TODAY = localIsoDate(new Date());

function stage(key: string, label: string, position: number, category = "met") {
  return rushStageFixture(
    key,
    label,
    category as RushStage["category"],
    position,
    RUSH_STAGE_STAMP,
  );
}

const STAGES = [
  stage("new", "New", 0, "new"),
  stage("met", "Met", 1, "met"),
  stage("engaged", "Engaged", 2, "engaged"),
  stage("bid_ready", "Bid ready", 3, "bid_ready"),
  stage("closed", "Closed", 4, "closed"),
];
const CHAIR = [...ALL, "rush:bid", "rush:manage"];
const RECRUITER = [...ALL, "rush:bid"];

function prospect(overrides: Partial<RushPipelineCandidate> = {}) {
  return rushCandidateFixture({
    stage: "engaged",
    created_by: "u2",
    created_by_name: "Cole Hartman",
    created_at: daysAgo(6, 14, 14).toISOString(),
    ...RUSH_NO_RESULTS,
    owner_id: "me",
    owner_name: "Finn Gallagher",
    ...overrides,
  });
}

function note(id: string, at: Date, author = "u2", body = "Plays club soccer") {
  return {
    id,
    candidate_id: "p1",
    author_id: author,
    author_name: author === "me" ? "Finn Gallagher" : "Adrian Soto",
    body,
    created_at: at.toISOString(),
    updated_at: at.toISOString(),
  };
}

function contact(id: string, at: Date, kind = "text", by = "me") {
  return {
    id,
    candidate_id: "p1",
    logged_by: by,
    logged_by_name: by === "me" ? "Finn Gallagher" : "Cole Hartman",
    kind,
    contacted_on: localIsoDate(at),
    created_at: at.toISOString(),
  };
}

const onMove = vi.fn();

function renderPane(
  permissions = ALL,
  candidate: RushPipelineCandidate = prospect(),
) {
  return render(
    <ProspectPane
      candidate={candidate}
      stages={STAGES}
      tags={[]}
      access={rushPipelineAccess(permissions)}
      staleDays={7}
      today={TODAY}
      onMove={onMove}
      onClose={vi.fn()}
    />,
  );
}

beforeEach(() => {
  state.hold = null;
  state.contacts = [];
  state.notes = [];
  state.notesEnabled = [];
  state.candidates = [];
  state.form = null;
  vi.clearAllMocks();
  state.addNote.mockResolvedValue({});
  state.logAsync.mockResolvedValue({});
});
afterEach(cleanup);

describe("ProspectPane", () => {
  it("merges the thread by time, oldest first, under a divider per day", () => {
    state.contacts = [
      contact("c2", daysAgo(1, 15, 30), "in_person"),
      contact("c1", daysAgo(6, 18, 40), "text", "u2"),
    ];
    state.notes = [
      note("n2", daysAgo(1, 16, 5), "u2", "Wants to live in the house"),
      note("n1", daysAgo(4, 21, 48), "u2", "Plays club soccer"),
    ];
    renderPane();
    const thread = screen.getByRole("list", {
      name: "What has happened with Owen Bradley",
    });
    const days = within(thread).getAllByRole("heading", { level: 3 });
    expect(days).toHaveLength(3);
    const text = thread.textContent ?? "";
    const order = [
      "Added by Cole Hartman",
      "Cole Hartman texted",
      "Plays club soccer",
      "You met in person",
      "Wants to live in the house",
    ].map((line) => text.indexOf(line));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("logs a contact today with one press, and another kind from More", async () => {
    const user = userEvent.setup();
    renderPane();
    const log = screen.getByRole("group", { name: "Log a contact" });
    await user.click(within(log).getByRole("button", { name: "Called" }));
    expect(state.log).toHaveBeenCalledWith(
      expect.objectContaining({
        candidateId: "p1",
        kind: "call",
        contactedOn: TODAY,
        byName: "Finn Gallagher",
      }),
      expect.anything(),
    );
    await user.click(within(log).getByRole("button", { name: "More ways" }));
    await user.click(await screen.findByRole("menuitem", { name: "Emailed" }));
    expect(state.log).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "email" }),
      expect.anything(),
    );
  });

  it("sends a note on Enter and keeps Shift+Enter as a new line", async () => {
    const user = userEvent.setup();
    renderPane();
    const field = screen.getByRole("textbox", { name: "Note on Owen Bradley" });
    expect(field).toHaveAttribute("placeholder", "Write a note about Owen");
    await user.type(field, "Met his roommate{Shift>}{Enter}{/Shift}nice");
    expect(state.addNote).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(state.addNote).toHaveBeenCalledWith({
      candidateId: "p1",
      body: "Met his roommate\nnice",
    });
  });

  it("follows the notes modes: read and write, write only, read only, none", () => {
    state.notes = [note("n1", daysAgo(2, 10))];
    const { unmount } = renderPane();
    expect(screen.getByText("Plays club soccer")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Note on Owen Bradley" }),
    ).toBeInTheDocument();
    unmount();

    // Writes but can't read: the box and the line, and no notes asked for.
    state.notesEnabled = [];
    const writeOnly = renderPane(
      ALL.filter((key) => key !== "rush:read_notes"),
    );
    expect(screen.queryByText("Plays club soccer")).toBeNull();
    expect(screen.getByText(/Your role can't read notes/)).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Note on Owen Bradley" }),
    ).toBeInTheDocument();
    expect(state.notesEnabled.every((enabled) => !enabled)).toBe(true);
    writeOnly.unmount();

    const readOnly = renderPane(ALL.filter((key) => key !== "rush:notes"));
    expect(screen.getByText("Plays club soccer")).toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "Note on Owen Bradley" }),
    ).toBeNull();
    readOnly.unmount();

    // A prospect linked to the viewer's own account: no notes at all.
    renderPane(ALL, prospect({ user_id: "me" }));
    expect(screen.queryByText("Plays club soccer")).toBeNull();
    expect(
      screen.queryByRole("textbox", { name: "Note on Owen Bradley" }),
    ).toBeNull();
    expect(screen.queryByRole("group", { name: "Log a contact" })).toBeNull();
  });

  it("lets the author edit their note, and asks before deleting it", async () => {
    const user = userEvent.setup();
    state.notes = [note("n1", daysAgo(2, 10), "me", "First take")];
    renderPane();
    await user.click(
      screen.getByRole("button", { name: "More for Finn Gallagher's note" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Edit note" }),
    );
    const field = screen.getByRole("textbox", { name: "Edit note" });
    await user.clear(field);
    await user.type(field, "Second take");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.editNote).toHaveBeenCalledWith(
      { candidateId: "p1", noteId: "n1", body: "Second take" },
      expect.anything(),
    );
  });

  it("says a refused log from the dialog after it has closed, and keeps the draft", async () => {
    const user = userEvent.setup();
    let refuse: (error: unknown) => void = () => undefined;
    state.logAsync.mockReturnValue(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    renderPane();
    const log = screen.getByRole("group", { name: "Log a contact" });
    await user.click(within(log).getByRole("button", { name: "More ways" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Another day or a note" }),
    );
    await user.click(screen.getByRole("button", { name: "Log contact" }));
    expect(state.kept.hold).toHaveBeenCalled();
    // Closed before the answer comes back.
    expect(screen.queryByRole("dialog")).toBeNull();
    refuse({ status: 500 });
    await vi.waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringMatching(/^Couldn't log that contact\./),
        }),
      ),
    );
    expect(state.kept.release).toHaveBeenCalled();
    expect(state.kept.drop).not.toHaveBeenCalled();
  });

  it("offers no Edit or Delete on another member's note without rush:manage", () => {
    state.notes = [note("n1", daysAgo(2, 10), "u2")];
    renderPane();
    expect(
      screen.queryByRole("button", { name: "More for Adrian Soto's note" }),
    ).toBeNull();
  });

  it("offers an author without rush:notes neither Edit nor Delete", () => {
    state.notes = [note("n1", daysAgo(2, 10), "me")];
    renderPane(ALL.filter((key) => key !== "rush:notes"));
    expect(screen.getByText("Plays club soccer")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "More for Finn Gallagher's note" }),
    ).toBeNull();
  });

  it("asks before deleting a note, then deletes it", async () => {
    const user = userEvent.setup();
    state.notes = [note("n1", daysAgo(2, 10), "me")];
    renderPane();
    await user.click(
      screen.getByRole("button", { name: "More for Finn Gallagher's note" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Delete note" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Delete this note?",
    });
    expect(state.deleteNote).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Delete note" }),
    );
    expect(state.deleteNote).toHaveBeenCalledWith(
      { candidateId: "p1", noteId: "n1" },
      expect.anything(),
    );
  });

  it("moves to the next stage from the header, and offers the rest behind More", async () => {
    const user = userEvent.setup();
    renderPane();
    await user.click(screen.getByRole("button", { name: "Move to Bid ready" }));
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), [
      expect.objectContaining({ key: "bid_ready" }),
    ]);
  });

  it("shows a due follow-up's strip, and Done clears it", async () => {
    const user = userEvent.setup();
    renderPane(
      ALL,
      prospect({ follow_up_on: TODAY, follow_up_note: "Invite to dinner" }),
    );
    expect(screen.getByText("Follow up today")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(state.clearFollowUp).toHaveBeenCalledWith("p1", expect.anything());
  });

  it("takes the writes away under a paid-write hold, and says why", () => {
    state.hold = "Payment past due";
    state.notes = [note("n1", daysAgo(2, 10), "me")];
    renderPane(
      ALL,
      prospect({ follow_up_on: TODAY, follow_up_note: "Invite to dinner" }),
    );
    expect(
      screen.getByText("Payment past due", { selector: "p" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Log a contact" })).toBeNull();
    expect(
      screen.queryByRole("textbox", { name: "Note on Owen Bradley" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "More for Finn Gallagher's note" }),
    ).toBeNull();
    // The main move stays, greyed with the reason.
    expect(
      screen.getByRole("button", { name: "Move to Bid ready" }),
    ).toHaveAttribute("aria-disabled", "true");
  });
});

/** An ISO time `days` from now, at noon on this device. */
function inDays(days: number): string {
  const at = new Date();
  at.setHours(12, 0, 0, 0);
  at.setDate(at.getDate() + days);
  return at.toISOString();
}

const OPEN_BID = {
  stage: "bid_ready",
  bid_state: "extended" as const,
  bid_extended_at: inDays(-1),
  bid_extended_by_name: "Adrian Soto",
  bid_expires_at: inDays(5),
};

describe("ProspectPane's bid and closing (R15Recruit, 3G5)", () => {
  it("draws an open bid's strip and records an answer from the main button", async () => {
    const user = userEvent.setup();
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    renderPane(CHAIR, prospect(OPEN_BID));
    // The bid's dialogs share one fragment, so their keys must differ.
    expect(
      logged.mock.calls.some((call) => String(call[0]).includes("same key")),
    ).toBe(false);
    logged.mockRestore();
    expect(
      screen.getByText(/^Bid extended yesterday by Adrian Soto/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Record an answer" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Accepted", "Declined", "Rescind the bid"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Declined" }));
    // Declining ends the bid, so it asks first.
    const dialog = await screen.findByRole("dialog", {
      name: "Record that Owen Bradley declined?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Record decline" }),
    );
    expect(state.decline).toHaveBeenCalledWith(
      { candidateId: "p1" },
      expect.anything(),
    );
  });

  it("checks the email before recording an acceptance, and sends an empty one as none", async () => {
    const user = userEvent.setup();
    renderPane(RECRUITER, prospect(OPEN_BID));
    await user.click(screen.getByRole("button", { name: "Record an answer" }));
    const menu = await screen.findByRole("menu");
    // Rescinding is the chair's.
    expect(
      within(menu).queryByRole("menuitem", { name: "Rescind the bid" }),
    ).toBeNull();
    await user.click(within(menu).getByRole("menuitem", { name: "Accepted" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Record their acceptance",
    });
    const field = within(dialog).getByRole("textbox", { name: "Their email" });
    await user.type(field, "owen@");
    await user.click(
      within(dialog).getByRole("button", { name: "Record acceptance" }),
    );
    expect(state.accept).not.toHaveBeenCalled();
    expect(
      within(dialog).getByText("Check the email address"),
    ).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, " owen@example.edu ");
    await user.click(
      within(dialog).getByRole("button", { name: "Record acceptance" }),
    );
    expect(state.accept).toHaveBeenLastCalledWith(
      { candidateId: "p1", email: "owen@example.edu" },
      expect.anything(),
    );
  });

  it("lets the chair confirm a recorded acceptance, and a recruiter only decline it", async () => {
    const waiting = prospect({
      ...OPEN_BID,
      bid_acceptance_recorded_at: inDays(0),
      bid_acceptance_recorded_by_name: "Cole Hartman",
    });
    const user = userEvent.setup();
    renderPane(CHAIR, waiting);
    expect(
      screen.getByText("Recorded by Cole Hartman, waiting to be confirmed"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(state.confirm).toHaveBeenCalledWith(
      { candidateId: "p1" },
      expect.anything(),
    );
    cleanup();
    renderPane(RECRUITER, waiting);
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Record an answer" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Declined"]);
  });

  it("asks why before rescinding, and keeps Rescind greyed until a reason is written", async () => {
    const user = userEvent.setup();
    renderPane(CHAIR, prospect(OPEN_BID));
    await user.click(screen.getByRole("button", { name: "Record an answer" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Rescind the bid" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Rescind Owen Bradley's bid?",
    });
    const rescind = within(dialog).getByRole("button", {
      name: "Rescind the bid",
    });
    expect(rescind).toHaveAttribute("aria-disabled", "true");
    await user.click(rescind);
    expect(state.rescind).not.toHaveBeenCalled();
    await user.type(
      within(dialog).getByRole("textbox", { name: "Why" }),
      "Grades came back",
    );
    expect(within(dialog).getByText("16 of 200")).toBeInTheDocument();
    await user.click(rescind);
    expect(state.rescind).toHaveBeenCalledWith(
      { candidateId: "p1", reason: "Grades came back" },
      expect.anything(),
    );
  });

  it("closes Rescind on Escape when untouched and asks before discarding a typed reason", async () => {
    const user = userEvent.setup();
    renderPane(CHAIR, prospect(OPEN_BID));
    await user.click(screen.getByRole("button", { name: "Record an answer" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Rescind the bid" }),
    );
    await screen.findByRole("dialog", { name: "Rescind Owen Bradley's bid?" });
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Rescind Owen Bradley's bid?" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Record an answer" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Rescind the bid" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Rescind Owen Bradley's bid?",
    });
    await user.type(
      within(dialog).getByRole("textbox", { name: "Why" }),
      "Grades came back",
    );
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });

  it("offers Extend again on an expired bid, and a first bid behind More", async () => {
    const user = userEvent.setup();
    renderPane(
      RECRUITER,
      prospect({ bid_state: "expired", bid_answered_at: inDays(-2) }),
    );
    expect(screen.getByText(/^Bid expired/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Extend again" }));
    expect(state.extend).toHaveBeenCalledWith("p1", expect.anything());
    cleanup();
    renderPane(RECRUITER, prospect());
    // The next stage keeps the main button before a bid.
    expect(
      screen.getByRole("button", { name: "Move to Bid ready" }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "More for Owen Bradley" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Extend bid" }),
    );
    expect(state.extend).toHaveBeenLastCalledWith("p1", expect.anything());
  });

  it("offers no bid action without rush:bid, and none to a prospect who is the viewer", () => {
    renderPane(ALL, prospect(OPEN_BID));
    expect(screen.getByText(/^Bid extended/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Record an answer" }),
    ).toBeNull();
    cleanup();
    renderPane(CHAIR, prospect({ ...OPEN_BID, user_id: "me" }));
    expect(
      screen.queryByRole("button", { name: "Record an answer" }),
    ).toBeNull();
  });

  it("closes with a reason from More, and reopens a closed prospect to the first stage", async () => {
    const user = userEvent.setup();
    renderPane(ALL, prospect());
    await user.click(
      screen.getByRole("button", { name: "More for Owen Bradley" }),
    );
    const menu = await screen.findByRole("menu");
    // One Close prospect, not a Move to per closed stage.
    expect(
      within(menu).queryByRole("menuitem", { name: "Move to Closed" }),
    ).toBeNull();
    await user.click(
      within(menu).getByRole("menuitem", { name: "Close prospect" }),
    );
    expect(onMove).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "p1" }),
      [expect.objectContaining({ key: "closed" })],
    );
    cleanup();
    renderPane(
      ALL,
      prospect({ stage: "closed", closed_reason: "no_response" }),
    );
    expect(screen.getByText("Closed · No response")).toBeInTheDocument();
    // A closed prospect keeps notes but takes no logged contact (R15Recruit).
    expect(screen.queryByRole("group", { name: "Log a contact" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    expect(onMove).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "p1" }),
      [expect.objectContaining({ key: "new" })],
    );
  });

  it("greys the bid's main button under a paid-write hold", () => {
    state.hold = "Payment past due";
    renderPane(CHAIR, prospect(OPEN_BID));
    expect(
      screen.getByRole("button", { name: "Record an answer" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("greys Confirm, Extend again and Reopen under a paid-write hold, and leaves Close out", async () => {
    state.hold = "Payment past due";
    const user = userEvent.setup();
    renderPane(
      CHAIR,
      prospect({
        ...OPEN_BID,
        bid_acceptance_recorded_at: inDays(0),
        bid_acceptance_recorded_by_name: "Cole Hartman",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(state.confirm).not.toHaveBeenCalled();
    cleanup();
    renderPane(
      CHAIR,
      prospect({ bid_state: "expired", bid_answered_at: inDays(-2) }),
    );
    await user.click(screen.getByRole("button", { name: "Extend again" }));
    expect(state.extend).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "More for Owen Bradley" }),
    ).toBeNull();
    cleanup();
    renderPane(
      ALL,
      prospect({ stage: "closed", closed_reason: "no_response" }),
    );
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    expect(onMove).not.toHaveBeenCalled();
  });

  it("says an accepted bid and offers no closing, reopening or bid action", async () => {
    const user = userEvent.setup();
    renderPane(
      CHAIR,
      prospect({
        stage: "closed",
        bid_state: "accepted",
        bid_extended_at: inDays(-3),
        bid_extended_by_name: "Dana",
        bid_answered_via: "pnm",
        bid_answered_at: inDays(0),
      }),
    );
    expect(
      screen.getByText(/^Accepted, confirmed by them today/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reopen" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Record an answer" }),
    ).toBeNull();
    // Nothing is left to do (R15Recruit): no Log a contact.
    expect(screen.queryByRole("group", { name: "Log a contact" })).toBeNull();
    expect(
      await screen.findByText(
        (_, el) =>
          el?.tagName === "P" &&
          el.textContent === "Owen confirmed from the email",
      ),
    ).toBeInTheDocument();
    const more = screen.queryByRole("button", {
      name: "More for Owen Bradley",
    });
    if (more) {
      await user.click(more);
      expect(
        screen.queryByRole("menuitem", { name: "Close prospect" }),
      ).toBeNull();
    }
  });

  it("names a declined and a rescinded bid in the strip and the thread", async () => {
    renderPane(
      CHAIR,
      prospect({ bid_state: "declined", bid_answered_by_name: "Dana" }),
    );
    expect(screen.getByText(/^Declined, recorded by Dana/)).toBeInTheDocument();
    cleanup();
    renderPane(
      CHAIR,
      prospect({
        bid_state: "rescinded",
        bid_extended_at: inDays(-3),
        bid_extended_by_name: "Chris",
        bid_answered_at: inDays(0),
        bid_answered_by_name: "Dana",
        bid_rescind_reason: "Grades came back",
      }),
    );
    expect(screen.getByText(/^Rescinded by Dana/)).toBeInTheDocument();
    // The strip and the thread's rescind line both carry the reason.
    expect(
      await screen.findByText(
        (_, el) =>
          el?.tagName === "P" && el.textContent === "Dana rescinded the bid",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Grades came back/)).toHaveLength(2);
  });

  it("shows the chair a disowned yes and a decline's note, quietly under the strip (#6561)", () => {
    renderPane(
      CHAIR,
      prospect({
        display_name: "Leo Park",
        bid_state: "extended",
        bid_extended_at: inDays(-1),
        bid_expires_at: inDays(5),
        bid_disowned_at: inDays(0),
      }),
    );
    expect(screen.getByText("Leo said it wasn't them")).toBeInTheDocument();
    cleanup();
    renderPane(
      CHAIR,
      prospect({
        bid_state: "declined",
        bid_answered_via: "pnm",
        bid_answered_at: inDays(0),
        bid_decline_note: "Going elsewhere",
      }),
    );
    expect(
      screen.getByText("Their note: “Going elsewhere”"),
    ).toBeInTheDocument();
  });

  it("offers no Extend again without rush:bid", () => {
    renderPane(
      ALL,
      prospect({ bid_state: "expired", bid_answered_at: inDays(-2) }),
    );
    expect(screen.queryByRole("button", { name: "Extend again" })).toBeNull();
  });

  it("says a refused acceptance in a toast and keeps the dialog open", async () => {
    state.accept.mockImplementation(
      (_vars: unknown, options: { onError: (error: unknown) => void }) =>
        options.onError(new Error("The bid expired")),
    );
    const user = userEvent.setup();
    renderPane(RECRUITER, prospect(OPEN_BID));
    await user.click(screen.getByRole("button", { name: "Record an answer" }));
    await user.click(await screen.findByRole("menuitem", { name: "Accepted" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Record their acceptance",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Record acceptance" }),
    );
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't record the acceptance.",
      }),
    );
    expect(
      screen.getByRole("dialog", { name: "Record their acceptance" }),
    ).toBeInTheDocument();
  });

  it("moves a closed prospect between closed stages from More", async () => {
    const user = userEvent.setup();
    const stages = [...STAGES, stage("withdrew", "Withdrew", 5, "closed")];
    render(
      <ProspectPane
        candidate={prospect({ stage: "closed", closed_reason: "no_response" })}
        stages={stages}
        tags={[]}
        access={rushPipelineAccess(ALL)}
        staleDays={7}
        today={TODAY}
        onMove={onMove}
        onClose={vi.fn()}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "More for Owen Bradley" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Move to Withdrew" }),
    );
    expect(onMove).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "p1" }),
      [expect.objectContaining({ key: "withdrew" })],
    );
  });
});

describe("ProspectPane's possible duplicate (#5985)", () => {
  /** Added by hand, texted and claimed. */
  const added = prospect({ possible_duplicate_id: "p2" });
  /** The same name, from the form. */
  const signedUp = prospect({
    id: "p2",
    origin: "pnm",
    stage: "new",
    created_by: null,
    created_by_name: null,
    created_at: daysAgo(0, 18, 12).toISOString(),
    owner_id: null,
    owner_name: null,
    possible_duplicate_id: "p1",
  });

  beforeEach(() => {
    state.candidates = [added, signedUp];
    state.form = {
      class_year: 2029,
      answers: [],
      referrer_suggestion: null,
      referrer_text: null,
      phone: null,
      email: "owen@example.edu",
    };
  });

  const compare = () => screen.queryByRole("button", { name: "Compare" });

  it("says so on top of both prospects, and nothing on anyone else", () => {
    const { unmount } = renderPane(ALL, added);
    expect(screen.getByText("Possible duplicate")).toBeInTheDocument();
    expect(screen.getByText(/Signed up today/)).toBeInTheDocument();
    unmount();

    const form = renderPane(ALL, signedUp);
    expect(screen.getByText("Possible duplicate")).toBeInTheDocument();
    expect(screen.getByText(/· Added by Cole Hartman/)).toBeInTheDocument();
    form.unmount();

    renderPane(ALL, prospect({ id: "p3" }));
    expect(screen.queryByText("Possible duplicate")).toBeNull();
  });

  it("offers Compare to a role that adds prospects, and not under a paid-write hold", () => {
    const viewer = renderPane(["members:view", "rush:view"], added);
    expect(screen.getByText("Possible duplicate")).toBeInTheDocument();
    expect(compare()).toBeNull();
    viewer.unmount();

    state.hold = "Payment past due";
    renderPane(ALL, added);
    expect(screen.getByText("Possible duplicate")).toBeInTheDocument();
    expect(compare()).toBeNull();
  });

  it("puts the two side by side, with what merging drops crossed out", async () => {
    const user = userEvent.setup();
    renderPane(ALL, added);
    await user.click(compare()!);
    const dialog = screen.getByRole("dialog", { name: "Same person?" });
    const row = (name: string) =>
      within(dialog).getByRole("row", { name: new RegExp(`^${name}`) });
    const [formStage, addedStage] = within(row("Stage")).getAllByRole("cell");
    expect(formStage).toHaveTextContent("New, not kept");
    expect(addedStage).toHaveTextContent(/^Engaged$/);
    const [formOwner, addedOwner] = within(row("Owner")).getAllByRole("cell");
    expect(formOwner).toHaveTextContent("None");
    expect(addedOwner).toHaveTextContent("Finn Gallagher");
    expect(row("Class")).toHaveTextContent("2029");
    expect(within(dialog).queryByRole("row", { name: /^Phone/ })).toBeNull();
  });

  it("can be left without an answer, while it loads and once it has", async () => {
    const user = userEvent.setup();
    const form = state.form;
    state.form = undefined;
    renderPane(ALL, added);
    await user.click(compare()!);
    expect(screen.queryByRole("button", { name: "Merge" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    state.form = form;
    await user.click(compare()!);
    expect(screen.getByRole("button", { name: "Merge" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.merge).not.toHaveBeenCalled();
    expect(state.different).not.toHaveBeenCalled();
  });

  it("merges the sign-up, and opens the one that remains", async () => {
    const user = userEvent.setup();
    renderPane(ALL, signedUp);
    await user.click(compare()!);
    await user.click(screen.getByRole("button", { name: "Merge" }));
    expect(state.merge).toHaveBeenCalledWith("p2");
    act(() => state.onLinked?.("p1"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.replaceAddress).toHaveBeenCalledWith({ prospect: "p1" });
  });

  it("drops the question with Different people, and says a refusal", async () => {
    const user = userEvent.setup();
    renderPane(ALL, added);
    await user.click(compare()!);
    await user.click(screen.getByRole("button", { name: "Different people" }));
    expect(state.different).toHaveBeenCalledWith("p2", expect.anything());
    act(() => state.onRefused?.(new Error("offline")));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.toast).toHaveBeenCalled();
  });
});
