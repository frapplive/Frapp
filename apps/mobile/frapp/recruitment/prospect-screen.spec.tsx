import { Keyboard } from "react-native";
import { useRouter } from "expo-router";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RushPipelineCandidate } from "@repo/hooks";
import type { RushPipelineAccess } from "@repo/hooks/rush-pipeline";

/**
 * One prospect on the phone (#7501, #9148), web's `prospect-pane.spec.tsx` and
 * `prospect-details.spec.tsx` as a screen: their card, with how far they have
 * come, the one main button for each place a prospect can be, the marks made
 * by hand, the invite it opens, their follow-up, the quick contacts and the
 * Log a contact sheet, the note field and its gate, Close and Reopen, the
 * paid-write hold, their details' gates, and the recheck before "gone". The
 * reads are stand-ins; the rules are `@repo/hooks`' own.
 */
const { state, mutation } = vi.hoisted(() => {
  const state = {
    entry: {} as Record<string, unknown>,
    pipeline: {} as Record<string, unknown>,
    hold: null as string | null,
    contacts: [] as unknown[],
    notes: [] as unknown[],
    notesFailed: false,
    notesLoading: false,
    contactsRead: "ready" as "ready" | "loading" | "failed",
    tryAgain: vi.fn(),
    names: null as unknown,
    opensVote: null as string | null,
    namesOf: null as string | null,
    form: null as unknown,
    formError: null as Error | null,
    onLinked: undefined as ((remainingId: string) => void) | undefined,
    toast: vi.fn(),
    calls: {} as Record<string, ReturnType<typeof vi.fn>>,
  };
  /** A write's stand-in, its calls kept under its name. */
  const mutation = (name: string) => () => {
    state.calls[name] ??= vi.fn();
    state.calls[`${name}Async`] ??= vi.fn(() => Promise.resolve({}));
    return {
      mutate: state.calls[name],
      mutateAsync: state.calls[`${name}Async`],
      change: state.calls[name],
      isPending: false,
    };
  };
  return { state, mutation };
});

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    FlatList: RenderingFlatList,
    Linking: { openURL: vi.fn(() => Promise.resolve()) },
  };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: { id: "c1", name: "Northfield" } }),
}));
// Where the invite's draft reads them (#8315).
vi.mock("@repo/hooks/invite-role-choices", async (importOriginal) => {
  const M = { id: "m", name: "Member", label: "Member" };
  const NM = { id: "nm", name: "New Member", label: "New Member" };
  return {
    ...(await importOriginal<
      typeof import("@repo/hooks/invite-role-choices")
    >()),
    useInviteRoleChoices: () => ({
      choices: [M, NM],
      defaultRole: "Member",
      everyone: null,
      bases: [M, NM],
      extras: [],
    }),
  };
});
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-invites")>()),
  useEmailInvites: mutation("invite"),
  useCreateProspectLink: mutation("ownLink"),
  useChapterLinks: () => ({ data: { links: [] } }),
  useCreateChapterLink: mutation("chapterLink"),
  useInvitableRoleIds: () => ({ data: ["m", "nm"], isPending: false }),
}));
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => ({
    data: [
      { id: "m", name: "Member", permissions: [] },
      { id: "nm", name: "New Member", permissions: [] },
    ],
    isPending: false,
  }),
}));
// Subpath imports escape a barrel mock: each read is mocked at its own path.
vi.mock("@repo/hooks/rush-entry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/rush-entry")>()),
  useRushEntry: () => state.entry,
}));
vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-pipeline")>()),
  useRushPipeline: () => state.pipeline,
  useRushContacts: () => ({
    data: state.contactsRead === "ready" ? state.contacts : undefined,
    isPending: state.contactsRead === "loading",
    isError: state.contactsRead === "failed",
    refetch: state.tryAgain,
  }),
  useRushNotes: () => ({
    data: state.notesFailed || state.notesLoading ? undefined : state.notes,
    isPending: state.notesLoading,
    isError: state.notesFailed,
    refetch: state.tryAgain,
  }),
  useMoveRushStage: mutation("move"),
  useLogRushContact: mutation("log"),
  useAddRushNote: mutation("addNote"),
  useEditRushNote: mutation("editNote"),
  useDeleteRushNote: mutation("deleteNote"),
  useClearRushFollowUp: mutation("clearFollowUp"),
  useSetRushFollowUp: mutation("setFollowUp"),
  useSetRushOwner: mutation("setOwner"),
  useRateRushCandidate: mutation("rate"),
  useSetRushCandidateTags: mutation("tags"),
  useCreateRushTag: mutation("createTag"),
  useRushMark: (mark: string) => mutation(mark)(),
  useRushSettings: () => ({
    data: { new_member_role_id: "nm", default_new_member_role_id: null },
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useChapterRoster: () => ({
    data: [{ user_id: "me", display_name: "Cole Hartman" }],
  }),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
    nameFor: () => "Cole Hartman",
  }),
}));
vi.mock("@repo/hooks/use-rush-bid-vote", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-bid-vote")>()),
  useRushBidVoteNames: (nameId: string | null) => {
    state.namesOf = nameId;
    return {
      tabs: state.names,
      voteId: state.opensVote,
      failed: false,
      tryAgain: vi.fn(),
    };
  },
}));
vi.mock("@repo/hooks/use-interest-form", () => ({
  useCandidateForm: () => ({
    data: state.form,
    isPending: false,
    isError: state.formError !== null,
    error: state.formError,
    refetch: vi.fn(),
  }),
  useLinkFormNamesake: ({
    onLinked,
  }: {
    onLinked?: (remainingId: string) => void;
  }) => {
    state.onLinked = onLinked;
    return mutation("merge")();
  },
  useDismissFormNamesake: mutation("different"),
  useConfirmFormReferrer: mutation("confirmReferrer"),
  useDismissFormReferrer: mutation("notReferrer"),
}));

import {
  DIRECTORY_WORDS,
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
} from "@repo/hooks";
import {
  rushCandidateFixture,
  rushPipelineFixture,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import { RUSH_BID_VOTE_WORDS as BID_VOTE } from "@repo/hooks/rush-bid-vote-words";
import { rushPipelineAccess } from "@repo/hooks/rush-pipeline";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import {
  RUSH_ACTION_WORDS as ACTIONS,
  RUSH_MARK_FAILED,
} from "@repo/hooks/rush-prospect-actions";
import { RUSH_CONTACT_KIND_PAST, TOAST_UNDO_WORD } from "@repo/validation";
import { ProspectScreen } from "@/frapp/recruitment/prospect-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

/** Today on this phone, in whatever time zone the run is in. */
const TODAY = "2026-12-10";

const stage = rushStageFixture;

const STAGES = [
  stage("new", "New", "new", 0),
  stage("met", "Met", "met", 0),
  stage("bid_ready", "Bid ready", "bid_ready", 0),
  stage("passed", "Passed", "closed", 0),
  stage("withdrew", "Withdrew", "closed", 1),
];

const candidate = (extra: Partial<RushPipelineCandidate> = {}) =>
  rushCandidateFixture({
    // Midday in UTC, so the day is the same in Tokyo.
    created_at: `${TODAY}T03:00:00.000Z`,
    ...extra,
  });

const MEMBER = ["members:view", "rush:view", "rush:add"];

function entry(permissions: string[]) {
  return {
    term: "Recruitment",
    access: rushPipelineAccess(permissions) as RushPipelineAccess,
    show: true,
    settled: true,
  };
}

function pipeline(
  candidates: RushPipelineCandidate[] = [candidate()],
  extra: Record<string, unknown> = {},
) {
  return {
    data: rushPipelineFixture({ stages: STAGES, candidates }),
    isError: false,
    error: null,
    isFetching: false,
    fetchStatus: "idle",
    refetch: vi.fn(() => Promise.resolve()),
    ...extra,
  };
}

let tree: ReactTestRenderer | undefined;
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <ProspectScreen candidateId="p1" />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const { find, press } = pressByLabel(() => tree!);
const labels = () =>
  find(/./).map((node) => node.props.accessibilityLabel as string);
const type = async (label: string, value: string) => {
  const [node] = find(label, "onChangeText");
  if (!node) throw new Error(`No field named ${label}`);
  await act(async () => node.props.onChangeText(value));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  // Local noon, so "today" is the same day in every time zone.
  vi.setSystemTime(new Date(2026, 11, 10, 12));
  state.calls = {};
  state.hold = null;
  state.contacts = [];
  state.notes = [];
  state.notesFailed = false;
  state.notesLoading = false;
  state.contactsRead = "ready";
  state.names = null;
  state.opensVote = null;
  state.namesOf = null;
  state.form = null;
  state.formError = null;
  state.entry = entry(MEMBER);
  state.pipeline = pipeline();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("a prospect on the phone", () => {
  it("names them on their card with how far they have come, and moves them on", async () => {
    await draw();
    const shown = text();
    expect(shown).toContain("Owen Bradley");
    expect(shown).toContain("Added by Finn");
    expect(shown).toContain("Next: Met");
    expect(labels()).toContain(`${WORDS.stageOf("Owen Bradley")}, New`);
    await press(WORDS.moveTo("Met"));
    expect(state.calls.move).toHaveBeenCalledWith(
      { candidateId: "p1", stage: "met", closedReason: undefined },
      expect.anything(),
    );
  });

  it("rates them on the card only for rush:view_results", async () => {
    state.pipeline = pipeline([
      candidate({ rating_average: 4.25, rating_count: 5 }),
    ]);
    await draw();
    expect(text()).not.toContain("from 5 ratings");
    act(() => tree?.unmount());
    state.entry = entry([...MEMBER, "rush:view_results"]);
    await draw();
    expect(text()).toContain("4.3");
    expect(text()).toContain("from 5 ratings");
  });

  it("logs Texted, Called and Met today with one press", async () => {
    await draw();
    await press(RUSH_CONTACT_KIND_PAST.call);
    expect(state.calls.log).toHaveBeenCalledWith(
      {
        candidateId: "p1",
        kind: "call",
        contactedOn: TODAY,
        byName: "Cole Hartman",
      },
      expect.anything(),
    );
    expect(labels()).toEqual(
      expect.arrayContaining([
        RUSH_CONTACT_KIND_PAST.text,
        "Met",
        WORDS.moreKinds,
      ]),
    );
  });

  it("opens the Log a contact sheet from More: another kind, or another day with a note", async () => {
    await draw();
    await press(WORDS.moreKinds);
    expect(text()).toContain(WORDS.logTitle("Owen Bradley"));
    await press(RUSH_CONTACT_KIND_PAST.email);
    expect(state.calls.log).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "email", contactedOn: TODAY }),
      expect.anything(),
    );
    expect(text()).not.toContain(WORDS.logTitle("Owen Bradley"));

    await press(WORDS.moreKinds);
    await type(WORDS.note, "Talked about the house");
    await press(WORDS.logCommit);
    expect(state.calls.logAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "text",
        contactedOn: TODAY,
        note: "Talked about the house",
      }),
    );
  });

  it("writes a note to a role with rush:notes, and hides the composer from one without", async () => {
    await draw();
    expect(find(WORDS.noteLabel("Owen Bradley"), "onChangeText")).toHaveLength(
      0,
    );

    state.entry = entry([...MEMBER, "rush:notes", "rush:read_notes"]);
    act(() => tree?.unmount());
    await draw();
    const [field] = find(WORDS.noteLabel("Owen Bradley"), "onChangeText");
    expect(field!.props.placeholder).toBe("Write a note about Owen");
    await type(WORDS.noteLabel("Owen Bradley"), "Great at the cookout");
    await press(WORDS.addNote);
    expect(state.calls.addNoteAsync).toHaveBeenCalledWith({
      candidateId: "p1",
      body: "Great at the cookout",
    });
  });

  // An iPhone's correction comes just behind the tap that makes it (#9105).
  it("keeps the correction made as a note is added, or an edited one saved", async () => {
    state.notes = [
      {
        id: "n1",
        candidate_id: "p1",
        author_id: "me",
        author_name: "Finn Gallagher",
        body: "Met him",
        created_at: "2026-12-09T12:00:00.000Z",
        updated_at: "2026-12-09T12:00:00.000Z",
      },
    ];
    state.entry = entry([...MEMBER, "rush:notes", "rush:read_notes"]);
    await draw();
    await press(WORDS.noteMenu("Finn Gallagher"));
    await press(WORDS.editNote);
    vi.useFakeTimers();
    vi.mocked(Keyboard.isVisible).mockReturnValue(true);
    const tapWithCorrection = async (box: string, button: string) => {
      await type(box, "Met at mcdonalds");
      await press(button);
      await type(box, "Met at McDonald’s");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
    };
    try {
      await tapWithCorrection(WORDS.editNote, WORDS.save);
      expect(state.calls.editNote).toHaveBeenCalledExactlyOnceWith(
        { candidateId: "p1", noteId: "n1", body: "Met at McDonald’s" },
        expect.anything(),
      );
      await tapWithCorrection(WORDS.noteLabel("Owen Bradley"), WORDS.addNote);
      expect(state.calls.addNoteAsync).toHaveBeenCalledExactlyOnceWith({
        candidateId: "p1",
        body: "Met at McDonald’s",
      });
    } finally {
      vi.mocked(Keyboard.isVisible).mockReturnValue(false);
      vi.useRealTimers();
    }
  });

  it("says a role that writes notes but can't read them can't see the others", async () => {
    state.entry = entry([...MEMBER, "rush:notes"]);
    await draw();
    expect(text()).toContain(WORDS.notesHidden);
  });

  it("shows a follow-up as a task, and ticks it off", async () => {
    state.pipeline = pipeline([
      candidate({ follow_up_on: TODAY, follow_up_note: "Ask about Friday" }),
    ]);
    await draw();
    expect(text()).toContain("Ask about Friday");
    expect(text()).toContain("Follow up today");
    await press(`${WORDS.done}, Ask about Friday`);
    expect(state.calls.clearFollowUpAsync).toHaveBeenCalledWith("p1");
    const [said] = state.toast.mock.calls[0]!;
    expect(said.line).toBe(WORDS.followUpDone);
    act(() => said.action.onAction());
    expect(state.calls.setFollowUpAsync).toHaveBeenCalledWith({
      candidateId: "p1",
      dueOn: TODAY,
      note: "Ask about Friday",
    });
  });

  it("keeps the note field and Log a contact when the notes don't load", async () => {
    state.entry = entry([...MEMBER, "rush:notes", "rush:read_notes"]);
    state.notesFailed = true;
    await draw();
    expect(text()).toContain(WORDS.cantLoadNotes);
    expect(find(WORDS.noteLabel("Owen Bradley"), "onChangeText")).toHaveLength(
      1,
    );
    expect(text()).toContain("Texted");
    await press(/^Try again/);
    expect(state.tryAgain).toHaveBeenCalledOnce();
  });

  it("holds the notes' place while they load, with everything else in reach", async () => {
    state.entry = entry([...MEMBER, "rush:notes", "rush:read_notes"]);
    state.notesLoading = true;
    await draw();
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === WORDS.loadingNotes,
      ).length,
    ).toBeGreaterThan(0);
    expect(find(WORDS.noteLabel("Owen Bradley"), "onChangeText")).toHaveLength(
      1,
    );
    expect(text()).toContain("Texted");
  });

  it("keeps Log a contact when what has happened doesn't load, and tries again", async () => {
    state.contactsRead = "failed";
    await draw();
    expect(text()).toContain(WORDS.cantLoadHistory);
    expect(text()).toContain("Texted");
    await press(/^Try again/);
    expect(state.tryAgain).toHaveBeenCalledOnce();
  });

  it("keeps who a follow-up is for when it is changed", async () => {
    state.pipeline = pipeline([
      candidate({
        follow_up_on: TODAY,
        follow_up_note: "Ask about Friday",
        follow_up_user_id: "u7",
      }),
    ]);
    await draw();
    await press(/^Ask about Friday/);
    await type(WORDS.whatToDo, "House tour");
    await press(WORDS.save);
    expect(state.calls.setFollowUp).toHaveBeenCalledWith(
      {
        candidateId: "p1",
        dueOn: TODAY,
        note: "House tour",
        forUserId: "u7",
      },
      expect.anything(),
    );
  });

  it("sets a follow-up from the plus, for tomorrow until another day is picked", async () => {
    await draw();
    await press(WORDS.addFollowUp);
    await type(WORDS.whatToDo, "Ask him to dinner");
    await press(WORDS.save);
    expect(state.calls.setFollowUp).toHaveBeenCalledWith(
      {
        candidateId: "p1",
        dueOn: "2026-12-11",
        note: "Ask him to dinner",
      },
      expect.anything(),
    );
  });

  it("reads a follow-up to a role that can't change one", async () => {
    state.entry = entry(["members:view", "rush:view"]);
    state.pipeline = pipeline([
      candidate({ follow_up_on: TODAY, follow_up_note: "Ask about Friday" }),
    ]);
    await draw();
    expect(text()).toContain("Ask about Friday");
    expect(find(`${WORDS.done}, Ask about Friday`)).toHaveLength(0);
    expect(find(WORDS.addFollowUp)).toHaveLength(0);
  });

  it("holds every write while paid writes are held, and says why", async () => {
    state.hold = "Billing needs attention";
    state.entry = entry([...MEMBER, "rush:notes", "rush:read_notes"]);
    await draw();
    expect(text()).toContain("Billing needs attention");
    expect(labels()).not.toContain(RUSH_CONTACT_KIND_PAST.text);
    expect(find(WORDS.noteLabel("Owen Bradley"), "onChangeText")).toHaveLength(
      0,
    );
    await press(WORDS.moveTo("Met"));
    expect(state.calls.move).not.toHaveBeenCalled();
    expect(labels()).not.toContain("More for Owen Bradley");
  });

  it("closes from the ..., asking which closed stage and why", async () => {
    await draw();
    await press("More for Owen Bradley");
    await press(ACTIONS.close);
    expect(text()).toContain(RUSH_MOVE_WORDS.pickStage);
    expect(state.calls.move).not.toHaveBeenCalled();
  });

  it("shows a closed prospect's reason and reopens them in the first working stage", async () => {
    state.pipeline = pipeline([
      candidate({ stage: "passed", closed_reason: "not_interested" }),
    ]);
    await draw();
    expect(text()).toContain("Passed, not interested");
    // Their stages give way to why.
    expect(text()).not.toContain("Next: ");
    // Notes still work; no logged contact (R15Recruit).
    expect(labels()).not.toContain(RUSH_CONTACT_KIND_PAST.call);
    expect(labels()).not.toContain(WORDS.moreKinds);
    await press(ACTIONS.reopen);
    expect(state.calls.move).toHaveBeenCalledWith(
      { candidateId: "p1", stage: "new", closedReason: undefined },
      expect.anything(),
    );
  });

  it("reads the pipeline again once before saying the prospect is gone", async () => {
    const refetch = vi.fn(() => Promise.resolve());
    state.pipeline = pipeline([], { refetch });
    await draw();
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(text()).toContain(RUSH_BOARD_WORDS.gone);
  });

  it("waits while the read is in flight, and never calls a prospect gone then", async () => {
    state.pipeline = pipeline([], {
      isFetching: true,
      fetchStatus: "fetching",
    });
    await draw();
    expect(text()).not.toContain(RUSH_BOARD_WORDS.gone);
  });

  it("says why a role without rush:view can't open it", async () => {
    state.entry = { ...entry(["members:view"]), show: false };
    await draw();
    expect(text()).toContain(RUSH_BOARD_WORDS.cantSee("Recruitment"));
  });
});

describe("a prospect's bid, marked by hand", () => {
  const CHAIR = [...MEMBER, "rush:bid", "members:invite"];
  const given: Partial<RushPipelineCandidate> = {
    stage: "bid_ready",
    bid_state: "extended",
    bid_extended_at: new Date(2026, 11, 9, 20).toISOString(),
    bid_extended_by_name: "Dana Reyes",
  };
  const joined: Partial<RushPipelineCandidate> = {
    ...given,
    bid_state: "accepted",
    bid_answered_at: new Date(2026, 11, 10, 9).toISOString(),
    bid_answered_by_name: "Dana Reyes",
    bid_answered_via: "member",
  };
  const show = async (
    extra: Partial<RushPipelineCandidate>,
    permissions = CHAIR,
  ) => {
    state.entry = entry(permissions);
    state.pipeline = pipeline([candidate(extra)]);
    await draw();
  };

  it("says a bid was given in place of the stage, with no stage to pick", async () => {
    await show(given);
    expect(text()).toContain("Bid given yesterday");
    expect(labels().filter((label) => /^Stage of/.test(label))).toEqual([]);
  });
  const openMore = () => press("More for Owen Bradley");
  const byMe = { candidateId: "p1", byName: "Cole Hartman" };

  it("marks a bid given from Bid ready in one press", async () => {
    await show({ stage: "bid_ready" });
    await press(ACTIONS.bidGiven);
    expect(state.calls.bidGivenAsync).toHaveBeenCalledWith(byMe);
  });

  it("says who gave them a bid, and marks them joined", async () => {
    await show(given);
    expect(text()).toContain("Dana gave Owen a bid");
    await press(ACTIONS.joined);
    expect(state.calls.joinedAsync).toHaveBeenCalledWith(byMe);
  });

  it("keeps Said no and Bid not given behind the dots, and asks nothing", async () => {
    await show(given);
    expect(labels()).not.toContain(ACTIONS.saidNo);
    await openMore();
    await press(ACTIONS.saidNo);
    expect(state.calls.saidNoAsync).toHaveBeenCalledWith(byMe);
    await openMore();
    await press(ACTIONS.bidNotGiven);
    expect(state.calls.bidNotGivenAsync).toHaveBeenCalledWith(byMe);
  });

  it("offers Undo for a mark that takes them off the board", async () => {
    await show(given);
    await press(ACTIONS.joined);
    const [notice] = state.toast.mock.calls.at(-1)!;
    expect(notice).toMatchObject({
      line: "Marked Owen joined",
      action: { label: TOAST_UNDO_WORD },
    });
    await act(async () => notice.action.onAction());
    expect(state.calls.notJoinedAsync).toHaveBeenCalledWith(byMe);
  });

  it("says who invited them, and then offers to invite again", async () => {
    await show({
      ...joined,
      invite: {
        pending: true,
        sent_at: new Date(2026, 11, 10, 10).toISOString(),
        sent_by_name: "Dana Reyes",
      },
    });
    expect(text()).toContain("invited Owen to Frapp");
    await openMore();
    expect(labels()).toContain(ACTIONS.inviteAgain);
  });

  it("invites someone who joined, with their address, the role and their id", async () => {
    state.form = { answers: [], email: "owen@example.edu" };
    await show({ ...joined, origin: "pnm" });
    expect(text()).toContain("Joined today");
    expect(text()).toContain("marked Owen joined");
    expect(labels()).not.toContain(RUSH_CONTACT_KIND_PAST.call);
    expect(labels()).not.toContain(WORDS.moreKinds);
    await press(ACTIONS.invite);
    expect(text()).toContain(DIRECTORY_WORDS.inviteTo("Northfield"));
    await press(DIRECTORY_WORDS.send);
    expect(state.calls.invite).toHaveBeenCalledWith(
      {
        role: "New Member",
        extraRoles: [],
        emails: ["owen@example.edu"],
        rushCandidateId: "p1",
      },
      expect.anything(),
    );
  });

  it("offers no invite to a role that can't send one, and takes a join back", async () => {
    await show(joined, [...MEMBER, "rush:bid"]);
    // Taking the join back is all there is, so it is its own button.
    expect(labels()).not.toContain("More for Owen Bradley");
    expect(labels()).not.toContain(ACTIONS.invite);
    await press(ACTIONS.notJoined);
    expect(state.calls.notJoinedAsync).toHaveBeenCalledWith(byMe);
  });

  it("says why someone who said no is closed, and gives them a bid again", async () => {
    await show({
      ...given,
      stage: "passed",
      closed_reason: "not_interested",
      bid_state: "declined",
      bid_answered_at: new Date(2026, 11, 10, 9).toISOString(),
      bid_answered_by_name: "Dana Reyes",
      bid_answered_via: "member",
    });
    expect(text()).toContain("Passed, said no to a bid");
    expect(text()).toContain("marked that Owen said no");
    await openMore();
    await press(ACTIONS.bidGiven);
    expect(state.calls.bidGivenAsync).toHaveBeenCalledWith(byMe);
  });

  it("says a refused mark, with the API's reason", async () => {
    state.calls.joinedAsync = vi.fn(() =>
      Promise.reject({ statusCode: 409, message: "They already said no." }),
    );
    await show(given);
    await press(ACTIONS.joined);
    expect(JSON.stringify(state.toast.mock.calls)).toContain(
      `${RUSH_MARK_FAILED.joined}. They already said no.`,
    );
  });

  it("marks nothing for a role without rush:bid", async () => {
    await show(given, MEMBER);
    expect(labels()).not.toContain(ACTIONS.joined);
    // Nothing waits behind a "...".
    expect(labels()).not.toContain("More for Owen Bradley");
    expect(labels()).not.toContain(ACTIONS.saidNo);
    expect(labels()).not.toContain(ACTIONS.bidNotGiven);
  });
});

describe("how the chapter voted on a prospect (#7674)", () => {
  const vote = {
    name_id: "n1",
    result: "not_passed" as const,
    closed_at: new Date(2026, 11, 9, 19).toISOString(),
    viewer_sees_names: false,
    names_seen_by: "nobody" as const,
  };
  const show = async (
    bidVote: RushPipelineCandidate["bid_votes"][number] = vote,
  ) => {
    state.pipeline = pipeline([
      candidate({ stage: "bid_ready", bid_votes: [bidVote] }),
    ]);
    await draw();
  };
  const doors = () =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityHint === BID_VOTE.showWhoVoted &&
        typeof node.props.onPress === "function",
    );
  /** What the line ends with: who reads the count, and that it opens. */
  const marks = () =>
    tree!.root
      .findAll(
        (node) =>
          node.type === Symbol && ["lock", "people"].includes(node.props.name),
      )
      .map((node) => node.props.name as string);
  const LINE = "The chapter voted not to give Owen a bid";

  it("draws the count with a lock, and opens who gave each answer", async () => {
    await show({
      ...vote,
      yes_count: 12,
      no_count: 31,
      abstain_count: 2,
      viewer_sees_names: true,
      names_seen_by: "runner",
    });
    expect(text().replace(/\u00a0/g, " ")).toContain(
      "Yesterday · 12 yes, 31 no, 2 abstained",
    );
    expect(text()).toContain(LINE);
    expect(marks()).toEqual(["lock", "people"]);
    expect(state.namesOf).toBeNull();
    state.names = [
      {
        answer: "yes",
        label: "Yes 1",
        people: [{ user_id: "u1", display_name: "Dana Reyes" }],
      },
    ];
    await act(async () => doors()[0]!.props.onPress());
    expect(state.namesOf).toBe("n1");
    expect(text()).toContain("Yes 1");
    expect(text()).toContain("Dana Reyes");
    // The sheet says whose vote it is, under its title.
    expect(
      tree!.root
        .findAllByType(Sheet)
        .filter((sheet) => sheet.props.open)
        .map(({ props }) => [props.title, props.meta]),
    ).toEqual([[BID_VOTE.whoVoted, "Owen Bradley"]]);
  });

  it("goes on to the vote from there, for whoever the API says may open it", async () => {
    const link = () =>
      tree!.root
        .findAllByType(LinkButton)
        .filter(({ props }) => props.label === BID_VOTE.openVote);
    state.names = [{ answer: "yes", label: "Yes 0", people: [] }];
    await show({ ...vote, viewer_sees_names: true, names_seen_by: "everyone" });
    await act(async () => doors()[0]!.props.onPress());
    expect(link()).toHaveLength(0);

    state.opensVote = "v1";
    await show({ ...vote, viewer_sees_names: true, names_seen_by: "everyone" });
    await act(async () => doors()[0]!.props.onPress());
    await act(async () => link()[0]!.props.onPress());
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/bid-vote?vote=v1",
    );
    expect(
      tree!.root.findAllByType(Sheet).filter((sheet) => sheet.props.open),
    ).toEqual([]);
  });

  it("shows a count with no names behind it as nothing to open", async () => {
    await show({ ...vote, yes_count: 12, no_count: 31, abstain_count: 2 });
    expect(text()).toMatch(/12.yes/);
    expect(marks()).not.toContain("people");
    expect(doors()).toEqual([]);
  });

  it("is the result alone, with nothing to press, for everybody else", async () => {
    await show();
    expect(text()).toContain(LINE);
    expect(text()).not.toMatch(/\d+ yes/);
    expect(marks()).toEqual([]);
    expect(doors()).toEqual([]);
  });
});

describe("a possible duplicate on the phone (#5985)", () => {
  const COMPARE = `${WORDS.compare}, ${WORDS.duplicate}`;
  /** Added by hand and claimed: the screen's own prospect. */
  const added = candidate({
    stage: "met",
    owner_id: "me",
    owner_name: "Cole Hartman",
    possible_duplicate_id: "p2",
  });
  /** The same name, from the form. */
  const signedUp = candidate({
    id: "p2",
    origin: "pnm",
    stage: "new",
    possible_duplicate_id: "p1",
  });

  beforeEach(() => {
    state.pipeline = pipeline([added, signedUp]);
    state.form = { class_year: 2029, answers: [], email: "owen@example.edu" };
  });

  it("says so on top, with Compare for a role that adds prospects", async () => {
    await draw();
    expect(text()).toContain(WORDS.duplicate);
    expect(find(COMPARE)).toHaveLength(1);
    act(() => tree?.unmount());

    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    expect(text()).toContain(WORDS.duplicate);
    expect(find(COMPARE)).toHaveLength(0);
    act(() => tree?.unmount());

    state.pipeline = pipeline([candidate()]);
    await draw();
    expect(text()).not.toContain(WORDS.duplicate);
  });

  it("compares the two and merges the sign-up", async () => {
    await draw();
    await press(COMPARE);
    const shown = text();
    expect(shown).toContain(WORDS.samePerson);
    expect(shown).toContain("2029");
    expect(shown).toContain(WORDS.mergeLine);
    // The sign-up's New gives way to the hand-added one's Met.
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === `New, ${WORDS.notKept}` &&
          node.props.numberOfLines === 3,
      ).length,
    ).toBeGreaterThan(0);
    await press(WORDS.merge);
    expect(state.calls.merge).toHaveBeenCalledWith("p2");
    await act(async () => state.onLinked?.("p1"));
    // The open prospect is the one that remains, so it stays open.
    expect(text()).not.toContain(WORDS.samePerson);
    expect(vi.mocked(useRouter)().replace).not.toHaveBeenCalled();
  });

  it("opens the prospect that remains after merging from the sign-up's screen", async () => {
    state.pipeline = pipeline([
      candidate({ id: "p1", origin: "pnm", possible_duplicate_id: "p2" }),
      candidate({ id: "p2", possible_duplicate_id: "p1" }),
    ]);
    await draw();
    await press(COMPARE);
    await press(WORDS.merge);
    expect(state.calls.merge).toHaveBeenCalledWith("p1");
    await act(async () => state.onLinked?.("p2"));
    expect(vi.mocked(useRouter)().replace).toHaveBeenCalledWith(
      "/prospect?prospect=p2",
    );
  });

  it("drops the question with Different people", async () => {
    await draw();
    await press(COMPARE);
    await press(WORDS.differentPeople);
    expect(state.calls.different).toHaveBeenCalledWith("p2", expect.anything());
    expect(state.calls.merge).not.toHaveBeenCalled();
  });
});

describe("their details", () => {
  it("asks whether the member the form matched referred them, then says Confirmed", async () => {
    state.form = {
      answers: [],
      email: "owen@example.edu",
      referrer_text: "Colby H",
      referrer_suggestion: { user_id: "u2", display_name: "Cole Hartman" },
      referrer_confirmed: false,
    };
    await draw();
    expect(text()).toContain(WORDS.typedReferrer("Colby H"));
    await press(WORDS.confirmReferrer("Cole Hartman"));
    expect(state.calls.confirmReferrer).toHaveBeenCalledWith("p1");
    await press(WORDS.notReferrer("Cole Hartman"));
    expect(state.calls.notReferrer).toHaveBeenCalledWith("p1");
    act(() => tree?.unmount());

    state.form = { ...(state.form as object), referrer_confirmed: true };
    await draw();
    expect(labels()).toContain(WORDS.referrerConfirmed);
    expect(find(WORDS.confirmReferrer("Cole Hartman"))).toHaveLength(0);
    // A wrong yes can be taken back.
    expect(find(WORDS.notReferrer("Cole Hartman"))).toHaveLength(1);
  });

  it("says a form that didn't load only for a prospect who signed up", async () => {
    state.form = undefined;
    state.formError = new Error("offline");
    await draw();
    expect(text()).not.toContain(WORDS.cantLoadForm);
    act(() => tree?.unmount());

    state.pipeline = pipeline([candidate({ origin: "pnm" })]);
    await draw();
    expect(text()).toContain(WORDS.cantLoadForm);
  });

  it("reads the stage and owner as words to a role that can't change them", async () => {
    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    const shown = text();
    expect(shown).toContain("New");
    expect(shown).toContain(WORDS.noOwner);
    expect(
      labels().some((l) => l.startsWith(WORDS.stageOf("Owen Bradley"))),
    ).toBe(false);
    expect(labels()).not.toContain(WORDS.claim);
    expect(shown).not.toContain(WORDS.yourRating);
    expect(shown).not.toContain(WORDS.tags);
  });

  it("lets rush:add pick the stage and claim an unowned prospect", async () => {
    await draw();
    expect(
      labels().some((l) => l.startsWith(WORDS.stageOf("Owen Bradley"))),
    ).toBe(true);
    await press(WORDS.claim);
    expect(state.calls.setOwner).toHaveBeenCalledWith(
      {
        candidateId: "p1",
        ownerId: "me",
        ownerName: "Cole Hartman",
        onlyIfUnowned: true,
      },
      expect.anything(),
    );
  });

  it("rates for rush:vote", async () => {
    state.entry = entry([...MEMBER, "rush:vote"]);
    await draw();
    expect(text()).toContain(WORDS.yourRating);
    await press(WORDS.rateStep(4, 5));
    expect(state.calls.rate).toHaveBeenCalledWith(
      { candidateId: "p1", rating: 4 },
      expect.anything(),
    );
  });

  it("shows tags with Add to a role that writes notes", async () => {
    state.entry = entry([...MEMBER, "rush:notes"]);
    state.pipeline = {
      ...pipeline([candidate({ tag_ids: ["t1"] })]),
      data: {
        stages: STAGES,
        tags: [
          { id: "t1", label: "Legacy" },
          { id: "t2", label: "Athlete" },
        ],
        candidates: [candidate({ tag_ids: ["t1"] })],
        stale_days: 7,
      },
    };
    await draw();
    expect(text()).toContain("Legacy");
    expect(labels()).toContain("Remove Legacy");
    expect(labels()).toContain(`${WORDS.addTag} a tag to Owen Bradley`);
  });
});
