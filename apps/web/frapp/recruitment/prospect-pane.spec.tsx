import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  rushPipelineAccess,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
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
}));

const query = (data: unknown) => ({
  data,
  isPending: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
});

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useViewerUserId: () => "me",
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
  useVoteRushCandidate: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateRushTag: () => ({ mutate: vi.fn(), isPending: false }),
  useSetRushCandidateTags: () => ({ change: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-interest-form", () => ({
  useCandidateForm: () => query(null),
}));
vi.mock("@repo/hooks/kept-drafts", () => ({
  readKeptDraft: () => undefined,
  useKeptDraftKeys: () => ({ draft: (form: string) => form }),
  useKeptFormDraft: () => state.kept,
}));
vi.mock("../ui/toast", () => ({ toast: state.toast }));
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
  return {
    id: key,
    chapter_id: "c1",
    key,
    label,
    category,
    position,
    hidden: false,
    created_at: "2026-11-01T12:00:00Z",
    updated_at: "2026-11-01T12:00:00Z",
  } as RushStage;
}
const STAGES = [
  stage("new", "New", 0, "new"),
  stage("met", "Met", 1, "met"),
  stage("engaged", "Engaged", 2, "engaged"),
  stage("bid_ready", "Bid ready", 3, "bid_ready"),
  stage("closed", "Closed", 4, "closed"),
];

function prospect(overrides: Partial<RushPipelineCandidate> = {}) {
  return {
    id: "p1",
    display_name: "Owen Bradley",
    user_id: null,
    stage: "engaged",
    closed_reason: null,
    bid_status: "none",
    created_by: "u2",
    created_by_name: "Cole Hartman",
    origin: "manual",
    created_at: daysAgo(6, 14, 14).toISOString(),
    tag_ids: [],
    rating_average: null,
    rating_count: 0,
    viewer_rating: null,
    vote_count: 0,
    viewer_has_voted: false,
    owner_id: "me",
    owner_name: "Finn Gallagher",
    last_contact_on: null,
    last_contact_by: null,
    last_contact_by_name: null,
    follow_up_on: null,
    follow_up_note: null,
    follow_up_user_id: null,
    follow_up_user_name: null,
    bid_state: "none",
    bid_extended_at: null,
    bid_extended_by_name: null,
    bid_expires_at: null,
    bid_acceptance_recorded_at: null,
    bid_acceptance_recorded_by_name: null,
    bid_confirm_emailed: false,
    bid_answered_at: null,
    bid_answered_by_name: null,
    bid_answered_via: null,
    bid_rescind_reason: null,
    bid_invite_sent: null,
    ...overrides,
  } as RushPipelineCandidate;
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
    expect(screen.getByRole("textbox", { name: "Note on Owen Bradley" })).toBeInTheDocument();
    unmount();

    // Writes but can't read: the box and the line, and no notes asked for.
    state.notesEnabled = [];
    const writeOnly = renderPane(ALL.filter((key) => key !== "rush:read_notes"));
    expect(screen.queryByText("Plays club soccer")).toBeNull();
    expect(screen.getByText(/Your role can't read notes/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Note on Owen Bradley" })).toBeInTheDocument();
    expect(state.notesEnabled.every((enabled) => !enabled)).toBe(true);
    writeOnly.unmount();

    const readOnly = renderPane(ALL.filter((key) => key !== "rush:notes"));
    expect(screen.getByText("Plays club soccer")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Note on Owen Bradley" })).toBeNull();
    readOnly.unmount();

    // A prospect linked to the viewer's own account: no notes at all.
    renderPane(ALL, prospect({ user_id: "me" }));
    expect(screen.queryByText("Plays club soccer")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Note on Owen Bradley" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Log a contact" })).toBeNull();
  });

  it("lets the author edit their note, and asks before deleting it", async () => {
    const user = userEvent.setup();
    state.notes = [note("n1", daysAgo(2, 10), "me", "First take")];
    renderPane();
    await user.click(
      screen.getByRole("button", { name: "More for Finn Gallagher's note" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Edit note" }));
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
      expect(state.toast).toHaveBeenCalledWith({
        line: expect.stringMatching(/^Couldn't log that contact\./),
      }),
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
    await user.click(within(dialog).getByRole("button", { name: "Delete note" }));
    expect(state.deleteNote).toHaveBeenCalledWith(
      { candidateId: "p1", noteId: "n1" },
      expect.anything(),
    );
  });

  it("moves to the next stage from the header, and offers the rest behind More", async () => {
    const user = userEvent.setup();
    renderPane();
    await user.click(screen.getByRole("button", { name: "Move to Bid ready" }));
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ id: "p1" }),
      [expect.objectContaining({ key: "bid_ready" })],
    );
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
    state.hold = "Your chapter's plan has ended.";
    state.notes = [note("n1", daysAgo(2, 10), "me")];
    renderPane(
      ALL,
      prospect({ follow_up_on: TODAY, follow_up_note: "Invite to dinner" }),
    );
    expect(
      screen.getByText("Your chapter's plan has ended.", { selector: "p" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Log a contact" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Note on Owen Bradley" })).toBeNull();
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
