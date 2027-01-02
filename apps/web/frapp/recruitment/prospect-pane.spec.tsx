import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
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
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { recordAt } from "../shell/opens-as";
import { bidVoteAddress, PLACE_PATHS, prospectAddress } from "../shell/pages";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ProspectPane } from "./prospect-pane";

/**
 * A prospect's pane: their card and the stages it opens, their follow-up,
 * what members say, what has happened and logging a contact, what each notes
 * mode shows, and the writes a paid-write hold takes away.
 */

const state = vi.hoisted(() => ({
  hold: null as string | null,
  contacts: [] as unknown[],
  notes: [] as unknown[],
  notesEnabled: [] as boolean[],
  /** The vote the API says the viewer may open. */
  opensVote: null as string | null,
  log: vi.fn(),
  logAsync: vi.fn(),
  addNote: vi.fn(),
  toast: vi.fn(),
  kept: { hold: vi.fn(), drop: vi.fn(), release: vi.fn(), rebase: vi.fn() },
  setFollowUp: vi.fn(),
  notesRead: null as unknown,
  contactsRead: null as unknown,
  clearFollowUp: vi.fn(),
  editNote: vi.fn(),
  deleteNote: vi.fn(),
  mark: vi.fn(),
  followUp: vi.fn(),
  invite: vi.fn(),
  candidates: [] as unknown[],
  form: null as unknown,
  merge: vi.fn(),
  different: vi.fn(),
  onLinked: undefined as ((remainingId: string) => void) | undefined,
  onRefused: undefined as ((error: unknown) => void) | undefined,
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
    nameFor: (id: string) => (id === "me" ? "Finn Gallagher" : id),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-pipeline")>()),
  useRushPipeline: () => query({ candidates: state.candidates }),
  useRushContacts: () => state.contactsRead ?? query(state.contacts),
  useRushNotes: (_id: string, options?: { enabled?: boolean }) => {
    state.notesEnabled.push(options?.enabled ?? true);
    return options?.enabled === false
      ? { ...query(undefined), isPending: true }
      : (state.notesRead ?? query(state.notes));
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
    mutateAsync: async (id: string) => state.clearFollowUp(id),
    isPending: false,
  }),
  useSetRushFollowUp: () => ({
    mutate: state.setFollowUp,
    mutateAsync: async (input: unknown) => state.followUp(input),
    isPending: false,
  }),
  useSetRushOwner: () => ({ mutate: vi.fn(), isPending: false }),
  useRateRushCandidate: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateRushTag: () => ({ mutate: vi.fn(), isPending: false }),
  useSetRushCandidateTags: () => ({ change: vi.fn(), isPending: false }),
  useRushMark: (mark: string) => ({
    mutateAsync: async (input: unknown) => state.mark(mark, input),
    isPending: false,
  }),
  useRushSettings: () => query({ new_member_role_id: "r-new" }),
}));
vi.mock("@repo/hooks/use-rush-bid-vote", () => ({
  useRushBidVoteNames: () => ({
    tabs: [
      {
        answer: "yes",
        label: "Yes 1",
        people: [{ user_id: "u2", display_name: "Cole Hartman" }],
      },
      { answer: "no", label: "No 0", people: [] },
    ],
    voteId: state.opensVote,
    failed: false,
    tryAgain: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-invites")>()),
  useInvitableRoleIds: () => query(["r-new"]),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => query([{ id: "r-new", name: "New Member" }]),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => query({ name: "Northfield" }),
}));
vi.mock("../directory/invite-dialog", () => ({
  InviteDialog: (props: { onOpenChange: (open: boolean) => void }) => {
    state.invite(props);
    return (
      <button onClick={() => props.onOpenChange(false)}>
        Close the invite
      </button>
    );
  },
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
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@repo/hooks/kept-drafts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/kept-drafts")>()),
  readKeptDraft: () => undefined,
  useKeptDraftKeys: () => ({ draft: (form: string) => form }),
  useKeptFormDraft: () => state.kept,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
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
const RECRUITER = [...ALL, "rush:bid"];
const CHAIR = [...RECRUITER, "rush:manage", "members:invite"];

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
  stages = STAGES,
) {
  return inShell({
    at: prospectAddress(candidate.id),
    draw: ({ address }) =>
      recordAt(address)?.kind === "prospect" ? (
        <ProspectPane
          candidate={candidate}
          stages={stages}
          tags={[]}
          access={rushPipelineAccess(permissions)}
          staleDays={7}
          today={TODAY}
          onMove={onMove}
        />
      ) : (
        <Pane>
          <PaneHeader title={address} />
        </Pane>
      ),
  });
}

beforeEach(() => {
  state.hold = null;
  state.contacts = [];
  state.notes = [];
  state.notesRead = null;
  state.contactsRead = null;
  state.notesEnabled = [];
  state.opensVote = "v1";
  state.candidates = [];
  state.form = null;
  vi.clearAllMocks();
  state.addNote.mockResolvedValue({});
  state.logAsync.mockResolvedValue({});
  state.mark.mockResolvedValue({});
});
afterEach(cleanup);

describe("ProspectPane", () => {
  it("says how the chapter voted, and opens who voted where they may be seen (#7674)", async () => {
    const voted = (over: object) =>
      prospect({
        bid_votes: [
          {
            name_id: "n1",
            result: "passed",
            closed_at: daysAgo(1, 20).toISOString(),
            viewer_sees_names: false,
            names_seen_by: "nobody",
            ...over,
          },
        ],
      });
    const line = /The chapter voted to give Owen a bid/;
    const { unmount } = renderPane(ALL, voted({}));
    // Its pictures, past its own symbol: a lock on the count, people where it opens who voted.
    const drawn = () =>
      screen.getByText(line).closest("li")!.querySelectorAll("svg").length - 1;
    expect(drawn()).toBe(0);
    expect(screen.queryByRole("button", { name: line })).toBeNull();
    unmount();

    renderPane(
      ALL,
      voted({
        yes_count: 39,
        no_count: 4,
        abstain_count: 0,
        viewer_sees_names: true,
      }),
    );
    const opens = screen.getByRole("button", { name: line });
    expect(opens).toHaveTextContent("39 yes, 4 no");
    expect(drawn()).toBe(2);
    // The line holds a prospect's name, so its press is recorded without it.
    expect(
      [...opens.attributes].map(({ value }) => value).join(" "),
    ).not.toContain("Owen");
    await userEvent.click(opens);
    expect(
      within(screen.getByRole("dialog", { name: "Who voted" })).getByText(
        "Cole Hartman",
      ),
    ).toBeInTheDocument();

    // And on to the vote, by itself, whose arrow comes back to them.
    await userEvent.click(screen.getByRole("button", { name: "Open vote" }));
    const vote = screen.getByRole("heading", { name: bidVoteAddress("v1") });
    expect(spotOf(vote)).toBe("middle");
    await userEvent.click(
      within(vote.closest("header")!).getByRole("button", { name: /^Back to/ }),
    );
    await waitFor(() => expect(screen.getByText(line)).toBeVisible());
    expect(shown()).toMatchObject({
      address: prospectAddress("p1"),
      over: { address: PLACE_PATHS.recruitment },
    });
  });

  // Who may open a vote is the API's to say, and no permission here stands in.
  it.each([
    ["offers the way to the vote to a voter who can't rate", "v1", "rush:vote"],
    ["offers none to somebody who rates and has no part in the vote", null, ""],
  ])("%s", async (_, voteId, without) => {
    state.opensVote = voteId;
    renderPane(
      ALL.filter((key) => ![without, "rush:run_vote"].includes(key)),
      prospect({
        bid_votes: [
          {
            name_id: "n1",
            result: "passed",
            closed_at: daysAgo(1, 20).toISOString(),
            viewer_sees_names: true,
            names_seen_by: "everyone",
          },
        ],
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /The chapter voted/ }),
    );
    expect(screen.getByRole("dialog", { name: "Who voted" })).toBeVisible();
    expect(screen.queryAllByRole("button", { name: "Open vote" })).toHaveLength(
      voteId ? 1 : 0,
    );
  });

  it("lists what has happened, newest first, apart from what members say", () => {
    state.contacts = [
      contact("c2", daysAgo(1, 15, 30), "in_person"),
      contact("c1", daysAgo(3, 18, 40), "text", "u2"),
    ];
    state.notes = [note("n1", daysAgo(4, 21, 48), "u2", "Plays club soccer")];
    renderPane();
    const history = screen.getByRole("region", {
      name: "What has happened with Owen Bradley",
    });
    expect(
      within(history)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringMatching(/^You met them in person/),
      expect.stringMatching(/^Cole texted/),
      expect.stringMatching(/^Cole added them/),
    ]);
    expect(within(history).queryByText("Plays club soccer")).toBeNull();
    expect(screen.getByText("Plays club soccer")).toBeInTheDocument();
  });

  it("moves them to any stage from their card", async () => {
    const user = userEvent.setup();
    renderPane();
    await user.click(
      screen.getByRole("button", { name: "Stage of Owen Bradley, Engaged" }),
    );
    await user.click(
      await screen.findByRole("menuitemcheckbox", { name: "Met" }),
    );
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), [
      expect.objectContaining({ key: "met" }),
    ]);
  });

  it("rates them on their card only for a role that sees results", () => {
    const rated = prospect({ rating_average: 4.4, rating_count: 12 });
    const { unmount } = renderPane(ALL, rated);
    expect(screen.getByText("from 12 ratings")).toBeInTheDocument();
    unmount();
    renderPane(
      ALL.filter((key) => key !== "rush:view_results"),
      rated,
    );
    expect(screen.queryByText("from 12 ratings")).toBeNull();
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
    await user.click(within(log).getByRole("button", { name: "More" }));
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
    await user.click(within(log).getByRole("button", { name: "More" }));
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

  it("shows a follow-up as a task, ticks it off, and changes it from a press", async () => {
    const user = userEvent.setup();
    renderPane(
      ALL,
      prospect({ follow_up_on: TODAY, follow_up_note: "Invite to dinner" }),
    );
    expect(screen.getByText("Follow up today")).toBeInTheDocument();
    await user.click(
      screen.getByRole("checkbox", { name: "Done, Invite to dinner" }),
    );
    expect(state.clearFollowUp).toHaveBeenCalledWith("p1");
    await vi.waitFor(() => expect(state.toast).toHaveBeenCalledOnce());
    const [said] = state.toast.mock.calls[0]!;
    expect(said.line).toBe("Follow-up done");
    act(() => said.action.onAction());
    expect(state.followUp).toHaveBeenCalledWith({
      candidateId: "p1",
      dueOn: TODAY,
      note: "Invite to dinner",
    });

    await user.click(screen.getByRole("button", { name: /^Invite to dinner/ }));
    const what = screen.getByRole("textbox", { name: "What to do" });
    await user.clear(what);
    await user.type(what, "House tour");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.setFollowUp).toHaveBeenCalledWith(
      { candidateId: "p1", dueOn: TODAY, note: "House tour" },
      expect.anything(),
    );
  });

  it("opens an overdue follow-up on today, which can be saved", async () => {
    const user = userEvent.setup();
    renderPane(
      ALL,
      prospect({
        follow_up_on: localIsoDate(daysAgo(4, 12)),
        follow_up_note: "Invite to dinner",
      }),
    );
    await user.click(screen.getByRole("button", { name: /^Invite to dinner/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.setFollowUp).toHaveBeenCalledWith(
      expect.objectContaining({ dueOn: TODAY }),
      expect.anything(),
    );
  });

  it("keeps the note field, the contacts and Log a contact when the notes don't load", async () => {
    state.notesRead = { ...query(undefined), isError: true };
    renderPane();
    expect(
      screen.getByText("Couldn't load what members say"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Note on Owen Bradley" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Texted" })).toBeInTheDocument();
    expect(screen.getByText("Cole added them")).toBeInTheDocument();
  });

  it("holds the notes' place while they load, with everything else in reach", () => {
    state.notesRead = { ...query(undefined), isPending: true };
    renderPane();
    expect(screen.getByLabelText(WORDS.loadingNotes)).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Note on Owen Bradley" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Texted" })).toBeInTheDocument();
  });

  it("keeps Log a contact when what has happened doesn't load, and tries again", async () => {
    const user = userEvent.setup();
    const failed = {
      ...query(undefined),
      isError: true,
      error: new TypeError("Failed to fetch"),
    };
    state.contactsRead = failed;
    renderPane();
    expect(screen.getByText(WORDS.cantLoadHistory)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Texted" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Try again/ }));
    expect(failed.refetch).toHaveBeenCalledOnce();
  });

  it("keeps who a follow-up is for when it is changed", async () => {
    const user = userEvent.setup();
    renderPane(
      ALL,
      prospect({
        follow_up_on: TODAY,
        follow_up_note: "Invite to dinner",
        follow_up_user_id: "u7",
      }),
    );
    await user.click(screen.getByRole("button", { name: /^Invite to dinner/ }));
    await user.type(screen.getByRole("textbox", { name: "What to do" }), "s");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.setFollowUp).toHaveBeenCalledWith(
      {
        candidateId: "p1",
        dueOn: TODAY,
        note: "Invite to dinners",
        forUserId: "u7",
      },
      expect.anything(),
    );
  });

  it("keeps the notes on screen when a later read of them fails", () => {
    state.notesRead = {
      ...query([note("n1", daysAgo(1, 12))]),
      isError: true,
    };
    renderPane();
    expect(screen.getByText("Plays club soccer")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load what members say")).toBeNull();
  });

  it("adds a follow-up from the plus, for whoever may", async () => {
    const user = userEvent.setup();
    const { unmount } = renderPane();
    await user.click(screen.getByRole("button", { name: "Follow-up" }));
    expect(
      screen.getByRole("dialog", { name: "Follow-up" }),
    ).toBeInTheDocument();
    unmount();
    renderPane(["members:view", "rush:view"]);
    expect(screen.queryByRole("button", { name: "Follow-up" })).toBeNull();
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
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "More for Finn Gallagher's note" }),
    ).toBeNull();
    // The main move stays, greyed with the reason.
    expect(
      screen.getByRole("button", { name: "Move to Bid ready" }),
    ).toHaveAttribute("aria-disabled", "true");
  });
});

const GIVEN = {
  stage: "bid_ready",
  bid_state: "extended" as const,
  bid_extended_at: daysAgo(1, 20, 15).toISOString(),
  bid_extended_by_name: "Adrian Soto",
};
const JOINED = {
  ...GIVEN,
  bid_state: "accepted" as const,
  bid_answered_at: daysAgo(0, 11, 40).toISOString(),
  bid_answered_by_name: "Adrian Soto",
  bid_answered_via: "member" as const,
};
const SAID_NO = {
  ...JOINED,
  stage: "closed",
  closed_reason: "not_interested" as const,
  bid_state: "declined" as const,
};

/** The header's "..." opened, as its rows' words. */
async function openMore(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    screen.getByRole("button", { name: "More for Owen Bradley" }),
  );
  const menu = await screen.findByRole("menu");
  return within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.textContent);
}

describe("ProspectPane's bid, marked by hand (#8823)", () => {
  it.each([
    [
      "ready for a bid",
      { stage: "bid_ready" },
      "Bid ready",
      "Mark bid given",
      "bidGiven",
    ],
    ["given a bid", GIVEN, "Bid given yesterday", "Mark joined", "joined"],
  ])(
    "marks someone %s in one press, asking nothing",
    async (_where, over, line, button, mark) => {
      const user = userEvent.setup();
      renderPane(CHAIR, prospect(over));
      expect(screen.getByText(line)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: button }));
      expect(state.mark).toHaveBeenCalledExactlyOnceWith(mark, {
        candidateId: "p1",
        byName: "Finn Gallagher",
      });
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );

  it("offers Undo for a mark that takes them off the board, and only then", async () => {
    const user = userEvent.setup();
    renderPane(CHAIR, prospect({ stage: "bid_ready" }));
    await user.click(screen.getByRole("button", { name: "Mark bid given" }));
    cleanup();
    renderPane(CHAIR, prospect({ ...GIVEN, follow_up_on: "2026-12-30" }));
    await openMore(user);
    await user.click(screen.getByRole("menuitem", { name: "Said no" }));
    await vi.waitFor(() => expect(state.toast).toHaveBeenCalledOnce());
    const [said] = state.toast.mock.calls[0]!;
    expect(said).toMatchObject({
      line: "Marked that Owen said no",
      action: { label: "Undo" },
    });
    said.action.onAction();
    await vi.waitFor(() => expect(state.followUp).toHaveBeenCalledOnce());
    expect(state.mark).toHaveBeenLastCalledWith(
      "notSaidNo",
      expect.objectContaining({ candidateId: "p1" }),
    );
  });

  it("keeps the rest of a given bid behind More", async () => {
    const user = userEvent.setup();
    renderPane(CHAIR, prospect(GIVEN));
    expect(await openMore(user)).toEqual([
      "Said no",
      "Bid not given",
      "Invite to Frapp",
      "Close prospect",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Said no" }));
    expect(state.mark).toHaveBeenLastCalledWith("saidNo", expect.anything());
    await openMore(user);
    await user.click(screen.getByRole("menuitem", { name: "Bid not given" }));
    expect(state.mark).toHaveBeenLastCalledWith(
      "bidNotGiven",
      expect.anything(),
    );
  });

  it("offers a bid behind More before Bid ready, where the next stage leads", async () => {
    const user = userEvent.setup();
    renderPane(RECRUITER, prospect());
    expect(
      screen.getByRole("button", { name: "Move to Bid ready" }),
    ).toBeInTheDocument();
    expect((await openMore(user))[0]).toBe("Mark bid given");
  });

  it("says why someone is closed where their stages were", () => {
    renderPane(CHAIR, prospect(GIVEN));
    expect(screen.queryByText(/^Closed/)).toBeNull();
    expect(screen.getByText("Bid given yesterday")).toBeInTheDocument();
    cleanup();
    renderPane(CHAIR, prospect(SAID_NO));
    expect(screen.getByText("Closed, said no to a bid")).toBeInTheDocument();
    // Offered another, from More: Reopen is the button.
    expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument();
  });

  it("says who invited them, and offers another behind More until it is used", async () => {
    const user = userEvent.setup();
    const invite = {
      sent_at: daysAgo(0, 12, 0).toISOString(),
      sent_by_name: "Cole Hartman",
      pending: true,
    };
    renderPane(CHAIR, prospect({ ...JOINED, invite }));
    expect(screen.getByText("Cole invited Owen to Frapp")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Invite to Frapp" }),
    ).toBeNull();
    expect(await openMore(user)).toEqual(["Invite again", "Not joined"]);
  });

  it("says each mark in what has happened, with who made it", () => {
    renderPane(CHAIR, prospect(JOINED));
    expect(screen.getByText("Adrian gave Owen a bid")).toBeInTheDocument();
    expect(screen.getByText("Adrian marked Owen joined")).toBeInTheDocument();
    cleanup();
    renderPane(CHAIR, prospect(SAID_NO));
    expect(
      screen.getByText("Adrian marked that Owen said no"),
    ).toBeInTheDocument();
    cleanup();
    // Joined from their invite: nobody marked it.
    renderPane(
      CHAIR,
      prospect({
        ...JOINED,
        user_id: "u9",
        bid_answered_by_name: null,
        bid_answered_via: "pnm",
      }),
    );
    expect(screen.getByText("Owen joined Frapp")).toBeInTheDocument();
  });

  it("invites someone who joined with their address, the new-member role and their id", async () => {
    const user = userEvent.setup();
    state.form = { answers: [], email: "owen@example.edu" };
    renderPane(CHAIR, prospect({ ...JOINED, origin: "pnm" }));
    expect(screen.getByText("Joined today")).toBeInTheDocument();
    // Nothing is left to log once they joined.
    expect(screen.queryByRole("group", { name: "Log a contact" })).toBeNull();
    expect(state.invite).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Invite to Frapp" }));
    expect(state.invite).toHaveBeenLastCalledWith(
      expect.objectContaining({
        open: true,
        chapterName: "Northfield",
        prospect: {
          candidateId: "p1",
          email: "owen@example.edu",
          role: "New Member",
        },
      }),
    );
    await user.click(screen.getByRole("button", { name: "Close the invite" }));
    expect(
      screen.queryByRole("button", { name: "Close the invite" }),
    ).toBeNull();
    expect(await openMore(user)).toEqual(["Not joined"]);
  });

  it("offers no invite to someone already in the chapter", () => {
    renderPane(CHAIR, prospect({ ...JOINED, user_id: "u2" }));
    expect(
      screen.queryByRole("button", { name: "Invite to Frapp" }),
    ).toBeNull();
  });

  it("offers no mark without rush:bid, and none on the viewer themselves", () => {
    renderPane(ALL, prospect(GIVEN));
    expect(screen.getByText("Bid given yesterday")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark joined" })).toBeNull();
    cleanup();
    renderPane(CHAIR, prospect({ ...GIVEN, user_id: "me" }));
    expect(screen.queryByRole("button", { name: "Mark joined" })).toBeNull();
  });

  it("says a refused mark in a toast", async () => {
    state.mark.mockRejectedValue({ statusCode: 409 });
    const user = userEvent.setup();
    renderPane(CHAIR, prospect(GIVEN));
    await user.click(screen.getByRole("button", { name: "Mark joined" }));
    await vi.waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Couldn't mark them joined.",
        }),
      ),
    );
  });

  it("greys the main button under a paid-write hold, and takes More away", async () => {
    state.hold = "Payment past due";
    const user = userEvent.setup();
    renderPane(CHAIR, prospect(GIVEN));
    const button = screen.getByRole("button", { name: "Mark joined" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await user.click(button);
    expect(state.mark).not.toHaveBeenCalled();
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
});

describe("ProspectPane's closing (R15Recruit, 3G5)", () => {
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
    expect(screen.getByText("Closed, no response")).toBeInTheDocument();
    // A closed prospect keeps notes but takes no logged contact (R15Recruit).
    expect(screen.queryByRole("group", { name: "Log a contact" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    expect(onMove).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "p1" }),
      [expect.objectContaining({ key: "new" })],
    );
  });

  it("moves a closed prospect between closed stages from More", async () => {
    const user = userEvent.setup();
    const stages = [...STAGES, stage("withdrew", "Withdrew", 5, "closed")];
    renderPane(
      ALL,
      prospect({ stage: "closed", closed_reason: "no_response" }),
      stages,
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

  const compare = () =>
    screen.queryByRole("button", { name: "Compare, Possible duplicate" });

  it("says so on top of both prospects, and nothing on anyone else", () => {
    const { unmount } = renderPane(ALL, added);
    expect(screen.getByText("Possible duplicate")).toBeInTheDocument();
    expect(screen.getByText(/Signed up today/)).toBeInTheDocument();
    unmount();

    const form = renderPane(ALL, signedUp);
    expect(screen.getByText("Possible duplicate")).toBeInTheDocument();
    expect(screen.getByText("Added by Cole Hartman")).toBeInTheDocument();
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
    expect(shown().address).toBe(prospectAddress("p1"));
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
