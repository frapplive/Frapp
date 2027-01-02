import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RushPipelineCandidate } from "@repo/hooks";
import type { RushBidVote } from "@repo/hooks/rush-bid-vote";
import type { RushPipelineAccess } from "@repo/hooks/rush-pipeline";

/**
 * Recruitment on the phone (#7500, #9148): Yours and Everyone, who to reach out
 * to over everyone by stage, a hold's Move to, Add a prospect behind
 * `rush:add` and the paid-write hold, the vote on bids (#7674), the loading,
 * failed and empty states, and the "..."'s Sign-ups. Who is in each part is
 * `@repo/hooks/rush-people`'s, with its own spec; here the reads are stand-ins
 * and the rules are real.
 */
const state = vi.hoisted(() => ({
  entry: {} as Record<string, unknown>,
  pipeline: {} as Record<string, unknown>,
  hold: null as string | null,
  chatOnly: false,
  add: vi.fn(),
  move: vi.fn(),
  mark: vi.fn(),
  /** The chapter's running vote, as its read answers it. */
  vote: null as RushBidVote | null,
  voteRead: true,
  askedForVote: null as boolean | null,
  startVote: vi.fn(),
  enterResults: vi.fn(),
  online: true,
  /** The bounty board's read (#9507). */
  bounties: undefined as Record<string, unknown> | undefined,
  take: vi.fn(),
  turnIn: vi.fn(),
}));

// A picker's options are a FlatList's rows.
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/shell/read-only-row", async () => {
  const { Text } = await import("react-native");
  return {
    ReadOnlyRow: () => (state.chatOnly ? <Text>Read only</Text> : null),
  };
});
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({
    hold: state.hold,
    loading: false,
    chatOnly: state.chatOnly,
  }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useQueryOnline: () => state.online,
  useRushBountyBoard: () => ({ data: state.bounties, isError: false }),
  useTakeRushBounty: () => ({ mutate: state.take, isPending: false }),
  useGiveBackRushBounty: () => ({ mutate: vi.fn(), isPending: false }),
  useConfirmRushBounty: () => ({ mutate: vi.fn(), isPending: false }),
  useEndRushBounty: () => ({ mutate: vi.fn(), isPending: false }),
  usePostRushBounty: () => ({ mutate: vi.fn(), isPending: false }),
  useChangeRushBounty: () => ({ mutate: vi.fn(), isPending: false }),
  useTurnInRushBounty: () => ({ mutate: state.turnIn, isPending: false }),
  useSendBackRushBounty: () => ({ mutate: vi.fn(), isPending: false }),
}));
// Subpath imports escape a barrel mock: each read is mocked at its own path.
vi.mock("@repo/hooks/rush-entry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/rush-entry")>()),
  useRushEntry: () => state.entry,
}));
vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-pipeline")>()),
  useRushPipeline: () => state.pipeline,
  useAddRushProspect: () => ({ mutateAsync: state.add, isPending: false }),
  useMoveRushStage: () => ({ mutate: state.move, isPending: false }),
  useRushMark: (mark: string) => ({
    mutateAsync: async (input: unknown) => state.mark(mark, input),
    isPending: false,
  }),
  useSetRushFollowUp: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-rush-bid-vote", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-bid-vote")>()),
  useRunningRushBidVote: ({ enabled }: { enabled: boolean }) => {
    state.askedForVote = enabled;
    return {
      data: state.voteRead ? { vote: state.vote } : undefined,
      isFetched: state.voteRead,
    };
  },
  useRushBidVoteRunner: () => ({
    run: vi.fn(),
    start: state.startVote,
    enterResults: state.enterResults,
    busy: false,
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({ nameFor: () => "Cole Hartman" }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
}));

import { useRouter } from "expo-router";
import {
  RUSH_ADD_PROSPECT,
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
} from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { useKeptView } from "@repo/hooks/kept-view";
import { RUSH_NO_FILTERS } from "@repo/hooks/rush-filter-rows";
import { ActiveFilterChips } from "@repo/ui/phone/active-filter-chips";
import { RUSH_TO_DO_WORDS } from "@repo/hooks/rush-people";
import {
  RUSH_BID_VOTE_START_WORDS,
  RUSH_BID_VOTE_WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import {
  rushBidVoteFixture,
  rushCandidateFixture,
  rushPipelineFixture,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import { rushPipelineAccess } from "@repo/hooks/rush-pipeline";
import {
  CONTROL_WORDS,
  RUSH_CLOSED_REASON_LABELS,
  STATUS_WORDS,
  UNSAVED_CHANGES_WORDS,
  EMPTY_PLACES,
  RUSH_BOUNTY_WORDS,
} from "@repo/validation";
import {
  RecruitmentListScreen,
  resetRecruitmentViewForTests,
} from "@/frapp/recruitment/list-screen";
import { RECRUITMENT_LIST_WORDS as WORDS } from "@/frapp/recruitment/words";
import { FrappUi } from "@/frapp/ui/provider";
import { keptList } from "@/test/kept-list";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { viewWord } from "@/test/view-word";

/** Today on this phone, in whatever time zone the run is in. */
const TODAY = "2026-12-10";

const stage = rushStageFixture;

const STAGES = [
  stage("new", "New", "new", 0),
  stage("met", "Met", "met", 0),
  stage("passed", "Passed", "closed", 0),
];

const candidate = (
  id: string,
  name: string,
  extra: Partial<RushPipelineCandidate> = {},
) =>
  rushCandidateFixture({
    id,
    display_name: name,
    // Midday in UTC, so the day is the same in Tokyo.
    created_at: `${TODAY}T03:00:00.000Z`,
    ...extra,
  });

const PROSPECTS = [
  // Due: a follow-up today, owned by the viewer.
  candidate("p1", "Owen Bradley", {
    owner_id: "me",
    owner_name: "Me",
    follow_up_on: TODAY,
    follow_up_user_id: "me",
  }),
  // Going quiet: added weeks ago, never contacted, someone else's.
  candidate("p2", "Jonah Reeves", {
    owner_id: "u2",
    owner_name: "Chris",
    created_at: "2026-11-01T03:00:00.000Z",
  }),
  // Added today, the viewer's.
  candidate("p3", "Isaac Byrne", { owner_id: "me", owner_name: "Me" }),
  // Met, nobody's.
  candidate("p4", "Felix Arnold", { stage: "met" }),
  // Closed.
  candidate("p5", "Miles Cortez", {
    stage: "passed",
    closed_reason: "not_interested",
  }),
];

const MEMBER = ["members:view", "rush:view", "rush:add"];
const CHAIR = [...MEMBER, "rush:manage"];

function entry(permissions: string[], extra: Record<string, unknown> = {}) {
  return {
    term: "Recruitment",
    access: rushPipelineAccess(permissions) as RushPipelineAccess,
    show: true,
    settled: true,
    ...extra,
  };
}

function pipeline(
  candidates: RushPipelineCandidate[] = PROSPECTS,
  extra: Record<string, unknown> = {},
) {
  return {
    data: rushPipelineFixture({ stages: STAGES, candidates }),
    isError: false,
    error: null,
    isFetching: false,
    refetch: vi.fn(),
    ...extra,
  };
}

let tree: ReactTestRenderer | undefined;
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <RecruitmentListScreen />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const { find, press, longPress } = pressByLabel(() => tree!);
const { pick, views } = viewWord(() => tree!);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  // Local noon, so "today" is the same day in every time zone.
  vi.setSystemTime(new Date(2026, 11, 10, 12));
  resetRecruitmentViewForTests();
  state.entry = entry(MEMBER);
  state.pipeline = pipeline();
  state.hold = null;
  state.chatOnly = false;
  state.vote = null;
  state.voteRead = true;
  state.askedForVote = null;
  state.online = true;
  state.bounties = undefined;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("Recruitment's list on the phone", () => {
  it("keeps where each view was scrolled (#8669)", async () => {
    await draw();
    expect(keptList(tree!)).toBe("recruitment:yours");
    await pick(WORDS.everyone);
    expect(keptList(tree!)).toBe("recruitment:everyone");
  });

  it("is titled in the chapter's word, with Yours and Everyone counting the open prospects", async () => {
    state.entry = entry(MEMBER, { term: "Rush" });
    await draw();
    expect(text()).toContain("Rush");
    expect(text()).toContain(RUSH_ADD_PROSPECT.title);
    expect(await views()).toEqual([
      `${WORDS.yours}. 2`,
      `${WORDS.everyone}. 4`,
      RUSH_BOUNTY_WORDS.view,
    ]);
  });

  it("pins the season's bounties to the quest board, and takes a place (#9507)", async () => {
    state.bounties = {
      season_started_at: "2026-12-01T12:00:00.000Z",
      can_run: false,
      can_earn: true,
      earned: 150,
      bounties: [
        {
          id: "b-1",
          title: "Work the tabling table",
          details: null,
          points: 80,
          per_member: null,
          seats: 3,
          seats_left: 2,
          needs_prospect: false,
          ends_on: null,
          open: true,
          taken_down: false,
          mine: 0,
          can_start: true,
          posted_by_name: "Jordan",
        },
      ],
      mine: [],
      to_check: [],
      standings: [
        {
          place: 1,
          member_id: "m-1",
          display_name: "Owen Bradley",
          earned: 150,
        },
      ],
    };
    await draw();
    await pick(RUSH_BOUNTY_WORDS.view);
    const shown = text();
    expect(shown).toContain(RUSH_BOUNTY_WORDS.board);
    expect(shown).toContain("Work the tabling table");
    expect(shown).toContain("2 of 3 places left");
    expect(shown).toContain("1. Owen Bradley");
    // Nobody here runs bounties, so nothing offers to post one.
    expect(shown).not.toContain(RUSH_BOUNTY_WORDS.toCheck);
    await press(RUSH_BOUNTY_WORDS.take);
    expect(state.take).toHaveBeenCalledWith("b-1", expect.anything());
  });

  it("never offers Bounties to a role that can neither earn nor run them", async () => {
    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    expect(await views()).not.toContain(RUSH_BOUNTY_WORDS.view);
  });

  it("puts who to reach out to over everyone by stage", async () => {
    await draw();
    await pick(WORDS.everyone);
    const shown = text();
    const order = [
      RUSH_TO_DO_WORDS.due,
      "Owen Bradley",
      RUSH_TO_DO_WORDS.quiet,
      "Jonah Reeves",
      "Met",
      "Felix Arnold",
      "New",
      "Isaac Byrne",
      "Closed",
    ].map((word, index, all) =>
      shown.indexOf(word, index ? shown.indexOf(all[index - 1]!) : 0),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order).not.toContain(-1);
    // Whoever is closed is folded away.
    expect(shown).not.toContain("Miles Cortez");
  });

  it("holds only the viewer's own under Yours, and says when there are none", async () => {
    await draw();
    expect(text()).toContain("Isaac Byrne");
    expect(text()).not.toContain("Jonah Reeves");
    expect(text()).not.toContain("Felix Arnold");
    act(() => tree!.unmount());
    state.pipeline = pipeline([PROSPECTS[1]!]);
    await draw();
    expect(text()).toContain(WORDS.noneYours);
  });

  it("says a filter matches nobody rather than that none are theirs", async () => {
    function Filtered() {
      useKeptView("recruitment:filters", RUSH_NO_FILTERS, {
        ...RUSH_NO_FILTERS,
        owner: "u2",
      });
      return <RecruitmentListScreen />;
    }
    await act(async () => {
      tree = create(
        <FrappUi>
          <Filtered />
        </FrappUi>,
      );
    });
    expect(text()).toContain(RUSH_BOARD_WORDS.noMatch);
    expect(text()).not.toContain(WORDS.noneYours);
    act(() => dropAllKeptDrafts());
  });

  it("finds people by name from the bar, whatever stage they are in", async () => {
    await draw();
    const [page] = tree!.root.findAll((node) => !!node.props.bar?.search);
    const search = async (value: string) => {
      await act(async () => page!.props.bar.search.onChange(value));
    };
    await search("mi");
    expect(text()).toContain("Miles Cortez");
    expect(text()).not.toContain("Isaac Byrne");
    await search("zach");
    expect(text()).toContain(RUSH_BOARD_WORDS.noMatch);
    expect(text()).not.toContain("Miles Cortez");
    await search("");
    expect(text()).toContain("Isaac Byrne");
  });

  it("opens the closed ones from their heading, and keeps them open", async () => {
    await draw();
    await pick(WORDS.everyone);
    await press(/^Closed/);
    expect(text()).toContain("Miles Cortez");
    expect(text()).toContain(RUSH_CLOSED_REASON_LABELS.not_interested);
    // Left and come back to (#8644).
    act(() => tree!.unmount());
    await draw();
    expect(text()).toContain("Miles Cortez");
  });

  it("shows a rating only when the read has one", async () => {
    state.pipeline = pipeline(
      PROSPECTS.map((each) =>
        each.id === "p3"
          ? { ...each, rating_average: 4.25, rating_count: 5 }
          : each,
      ),
    );
    await draw();
    expect(find(/^Isaac Byrne, .*, 4\.3 from 5 ratings$/)).not.toHaveLength(0);
    expect(find(/^Owen Bradley, .*rating/)).toHaveLength(0);
  });

  it("says who may be a duplicate on their row", async () => {
    state.pipeline = pipeline(
      PROSPECTS.map((each) =>
        each.id === "p3" ? { ...each, possible_duplicate_id: "p4" } : each,
      ),
    );
    await draw();
    expect(
      find(new RegExp(`^Isaac Byrne, .*, ${STATUS_WORDS.duplicate}$`)),
    ).not.toHaveLength(0);
  });

  it("keeps the view picked on this phone for the next visit", async () => {
    await draw();
    await pick(WORDS.everyone);
    act(() => tree!.unmount());
    await draw();
    expect(text()).toContain("Jonah Reeves");
  });

  it("gives a role that can't own prospects Everyone alone", async () => {
    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    expect(await views()).toEqual([]);
    expect(text()).toContain("Jonah Reeves");
    expect(text()).not.toContain(RUSH_BOARD_WORDS.signups);
  });

  it("opens a prospect from their row", async () => {
    await draw();
    await press(/^Owen Bradley/);
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/prospect?prospect=p1",
    );
  });

  it("opens Sign-ups from its button in the header for anyone who can see the list", async () => {
    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    await press(RUSH_BOARD_WORDS.signups);
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/recruitment-signups",
    );
  });
});

describe("marks and moves", () => {
  it("puts someone given a bid, and someone who joined, under their own stages", async () => {
    const given = {
      bid_state: "extended" as const,
      bid_extended_at: new Date(2026, 11, 9, 20).toISOString(),
    };
    state.pipeline = pipeline(
      PROSPECTS.map((each) =>
        each.id === "p3"
          ? { ...each, ...given }
          : each.id === "p4"
            ? {
                ...each,
                ...given,
                bid_state: "accepted" as const,
                bid_answered_at: new Date(2026, 11, 10, 9).toISOString(),
              }
            : each.id === "p5"
              ? { ...each, ...given, bid_state: "declined" as const }
              : each,
      ),
    );
    state.entry = entry(CHAIR);
    await draw();
    await pick(WORDS.everyone);
    // Bid given is still open work; joined isn't, and isn't closed either.
    expect(await views()).toContain(`${WORDS.everyone}. 3`);
    expect(text()).toContain("Bid given yesterday");
    await longPress(/^Isaac Byrne/);
    // Their stage is hidden while the bid stands, so only closing is offered.
    expect(find(`${RUSH_MOVE_WORDS.moveTo} Met`)).toHaveLength(0);
    expect(find(`${RUSH_MOVE_WORDS.moveTo} Passed`)).toHaveLength(1);

    await press(/^Joined/);
    expect(text()).toContain("Joined today");
    expect(find(/^Felix Arnold/, "onLongPress")).toHaveLength(0);

    await press(/^Closed/);
    expect(text()).toContain("Said no to a bid");
  });

  it("marks someone given a bid joined from the row's ring", async () => {
    state.pipeline = pipeline(
      PROSPECTS.map((each) =>
        each.id === "p3"
          ? {
              ...each,
              bid_state: "extended" as const,
              bid_extended_at: new Date(2026, 11, 9, 20).toISOString(),
            }
          : each,
      ),
    );
    state.entry = entry([...CHAIR, "rush:bid"]);
    await draw();
    await press("Mark joined: Isaac Byrne");
    expect(state.mark).toHaveBeenCalledWith("joined", {
      candidateId: "p3",
      byName: "Cole Hartman",
    });
  });

  it("draws no ring for a role that can't mark bids", async () => {
    state.pipeline = pipeline(
      PROSPECTS.map((each) =>
        each.id === "p3" ? { ...each, bid_state: "extended" as const } : each,
      ),
    );
    state.entry = entry(CHAIR);
    await draw();
    expect(find(/^Mark joined/)).toHaveLength(0);
  });

  it("moves a prospect from a long press, asking why before closing", async () => {
    state.entry = entry(CHAIR);
    await draw();
    await longPress(/^Isaac Byrne/);
    await press(`${RUSH_MOVE_WORDS.moveTo} Met`);
    expect(state.move).toHaveBeenCalledWith(
      { candidateId: "p3", stage: "met", closedReason: undefined },
      expect.anything(),
    );
    await longPress(/^Isaac Byrne/);
    await press(`${RUSH_MOVE_WORDS.moveTo} Passed`);
    expect(text()).toContain(RUSH_MOVE_WORDS.question("Isaac Byrne"));
    await press(RUSH_CLOSED_REASON_LABELS.no_response);
    expect(state.move).toHaveBeenLastCalledWith(
      { candidateId: "p3", stage: "passed", closedReason: "no_response" },
      expect.anything(),
    );
  });

  it("moves someone from a hold on their card up top too", async () => {
    state.entry = entry(CHAIR);
    await draw();
    await longPress(/^Owen Bradley, Follow up/);
    await press(`${RUSH_MOVE_WORDS.moveTo} Met`);
    expect(state.move).toHaveBeenCalledWith(
      { candidateId: "p1", stage: "met", closedReason: undefined },
      expect.anything(),
    );
  });

  it("offers no Move to while the chapter's plan holds writes", async () => {
    state.entry = entry(CHAIR);
    state.hold = "Read only";
    await draw();
    expect(find(/^Isaac Byrne/, "onLongPress")).toHaveLength(0);
  });
});

describe("the bounty board (#9507)", () => {
  const notice = (over = {}) => ({
    id: "b-1",
    title: "Bring a prospect to the cookout",
    details: null,
    points: 100,
    per_member: null,
    seats: null,
    seats_left: null,
    needs_prospect: false,
    ends_on: null,
    open: true,
    taken_down: false,
    mine: 0,
    can_start: true,
    posted_by_name: "Jordan",
    ...over,
  });
  const board = (over = {}) => ({
    season_started_at: "2026-12-01T12:00:00.000Z",
    can_run: false,
    can_earn: true,
    earned: 0,
    bounties: [notice()],
    mine: [],
    to_check: [],
    standings: [],
    ...over,
  });

  it("offers New bounty in the bar to whoever runs bounties, and to nobody else", async () => {
    state.bounties = board();
    await draw();
    await pick(RUSH_BOUNTY_WORDS.view);
    expect(find(/^New bounty/)).toHaveLength(0);
    act(() => tree?.unmount());
    state.entry = entry([...MEMBER, "rush:bounties"]);
    state.bounties = board({ can_run: true });
    await draw();
    expect(find(/^New bounty/)).not.toHaveLength(0);
  });

  it("turns a bounty in from its sheet", async () => {
    state.bounties = board();
    await draw();
    await pick(RUSH_BOUNTY_WORDS.view);
    await press(RUSH_BOUNTY_WORDS.turnIn);
    const field = tree!.root.find(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        node.props.maxLength === 500,
    );
    await act(async () => field.props.onChangeText("Brought Casey"));
    const commits = find(RUSH_BOUNTY_WORDS.turnIn);
    await act(async () =>
      commits[commits.length - 1]!.props.onPress({
        nativeEvent: { pageX: 0, pageY: 0 },
      }),
    );
    expect(state.turnIn).toHaveBeenCalledWith(
      { id: "b-1", body: { proof_note: "Brought Casey", candidate_id: null } },
      expect.anything(),
    );
  });

  it("groups the member's quests, and hides prospect filters over the board", async () => {
    state.bounties = board({
      mine: [
        {
          id: "c-1",
          bounty_id: "b-9",
          bounty_title: "Design the flyer",
          points: 200,
          status: "confirmed",
          member_id: "me",
          member_name: "Me",
          proof_note: "done",
          prospect_id: null,
          prospect_name: null,
          turned_in_at: null,
          sent_back_reason: null,
          confirmed_at: "2026-12-05T12:00:00.000Z",
          can_decide: false,
        },
      ],
    });
    function Filtered() {
      useKeptView("recruitment:filters", RUSH_NO_FILTERS, {
        ...RUSH_NO_FILTERS,
        owner: "u2",
      });
      return <RecruitmentListScreen />;
    }
    await act(async () => {
      tree = create(
        <FrappUi>
          <Filtered />
        </FrappUi>,
      );
    });
    expect(tree!.root.findAllByType(ActiveFilterChips)).toHaveLength(1);
    await pick(RUSH_BOUNTY_WORDS.view);
    const shown = text();
    expect(shown).toContain("Paid");
    expect(shown).toContain("Design the flyer");
    expect(tree!.root.findAllByType(ActiveFilterChips)).toHaveLength(0);
    act(() => dropAllKeptDrafts());
  });
});

describe("adding a prospect", () => {
  it("is New prospect for rush:add, and sends the name", async () => {
    state.add.mockResolvedValue({});
    await draw();
    await press(/^New prospect/);
    expect(text()).toContain(RUSH_ADD_PROSPECT.title);
    const field = tree!.root.find(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        node.props.maxLength !== undefined,
    );
    await act(async () => field.props.onChangeText("Cam Whitaker"));
    await press(RUSH_ADD_PROSPECT.commit);
    expect(state.add).toHaveBeenCalledWith("Cam Whitaker");
  });

  it("is not offered to a role without rush:add", async () => {
    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    expect(find(/^New prospect/)).toHaveLength(0);
  });

  it("is greyed while a change can't be saved", async () => {
    state.hold = "You're offline";
    await draw();
    await press(/^New prospect/);
    expect(text()).not.toContain(RUSH_ADD_PROSPECT.commit);
  });

  it("is gone in a chat only chapter, which says Read only (#8877)", async () => {
    state.hold = "Read only";
    state.chatOnly = true;
    await draw();
    expect(find(/^New prospect/)).toHaveLength(0);
    expect(text()).toContain("Read only");
  });
});

describe("the chapter's vote on bids (#7674)", () => {
  const RUNNER = [...CHAIR, "rush:run_vote"];
  const START = RUSH_BID_VOTE_START_WORDS;
  const BID_READY = {
    stages: [...STAGES, stage("bid_ready", "Bid ready", "bid_ready", 0)],
    candidates: [
      ...PROSPECTS,
      candidate("p6", "Joel Bergstrom", { stage: "bid_ready" }),
      candidate("p7", "Kai Nakamura", {
        stage: "bid_ready",
        created_at: "2026-12-01T03:00:00.000Z",
      }),
    ],
  };
  const chair = (extra: Record<string, unknown> = {}) => {
    state.entry = entry(RUNNER, extra);
    state.pipeline = {
      ...pipeline(),
      data: rushPipelineFixture(BID_READY),
    };
  };
  /** What the header offers about a vote, its "..." opened if it has one. */
  const offered = async () => {
    if (find(/^More for/).length > 0) await press(/^More for/);
    return find(/vote/i).map((node) => node.props.accessibilityLabel as string);
  };

  it("has one card over every view while a vote runs, which opens it", async () => {
    state.vote = rushBidVoteFixture({ id: "v9" });
    await draw();
    const row = new RegExp(`^${RUSH_BID_VOTE_WORDS.title}, `);
    expect(find(row)).not.toHaveLength(0);
    await pick(WORDS.everyone);
    await press(row);
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/bid-vote?vote=v9",
    );
  });

  it("draws no card, and reads no vote, where there is none to see", async () => {
    await draw();
    expect(text()).not.toContain(RUSH_BID_VOTE_WORDS.title);
    expect(state.askedForVote).toBe(true);
    act(() => tree!.unmount());
    state.entry = entry([], { show: false, settled: false });
    await draw();
    expect(state.askedForVote).toBe(false);
  });

  it("starts from the menu and Bid ready's heading, only for whoever runs votes", async () => {
    chair();
    state.entry = entry(CHAIR);
    await draw();
    expect(await offered()).toHaveLength(0);
    act(() => tree!.unmount());

    chair();
    await draw();
    expect(await offered()).toContain(START.title);
    act(() => tree!.unmount());

    await draw();
    await pick(WORDS.everyone);
    // Beside Bid ready alone, though every stage is on the page.
    expect(find(START.title)).toHaveLength(1);
    await press(START.title);
    expect(text()).toContain(START.room);
    expect(text()).toContain(START.until);
  });

  it("offers no second vote while one runs", async () => {
    chair();
    state.vote = rushBidVoteFixture({ id: "v9", viewer_runs: true });
    await draw();
    await pick(WORDS.everyone);
    expect(find(START.title)).toHaveLength(0);
    expect(await offered()).not.toContain(START.title);
  });

  it.each([
    ["with nobody Bid ready", () => (state.pipeline = pipeline())],
    ["offline", () => (state.online = false)],
    ["while the plan holds writes", () => (state.hold = "Read only")],
    ["before the running vote is read", () => (state.voteRead = false)],
  ])("can't start %s", async (_when, change) => {
    chair();
    change();
    await draw();
    await press(/^More for/);
    const [item] = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "menuitem" &&
        String(node.props.accessibilityLabel).startsWith(START.title),
    );
    expect(item?.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("starts in the room or for a day, and opens what it started", async () => {
    state.startVote.mockResolvedValue(rushBidVoteFixture({ id: "v2" }));
    chair();
    await draw();
    await press(/^More for/);
    await press(START.title);
    // A day vote is what it opens on: tomorrow, 8:00 PM here.
    expect(text()).toContain("8:00 PM");
    await press(START.start);
    expect(state.startVote).toHaveBeenLastCalledWith({
      mode: "until",
      closes_at: new Date(2026, 11, 11, 20).toISOString(),
    });
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/bid-vote?vote=v2",
    );
    expect(text()).not.toContain(START.room);

    await press(/^More for/);
    await press(START.title);
    await press(START.room);
    expect(text()).not.toContain("8:00 PM");
    await press(START.start);
    expect(state.startVote).toHaveBeenLastCalledWith({ mode: "room" });
  });

  it("keeps both steps' picks going back and forth between them", async () => {
    chair();
    await draw();
    await press(/^More for/);
    await press(START.title);
    await press(START.room);
    await press(START.enterResult);
    const picked = (word: string) =>
      tree!.root
        .findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            node.props.accessibilityLabel === word,
        )
        .map((node) => node.props.accessibilityState?.checked);
    await act(async () => find(RUSH_BID_VOTE_WORDS.passed)[0]!.props.onPress());
    // The sheet's own arrow, drawn over the screen's.
    const stepBack = () =>
      act(async () => find(CONTROL_WORDS.back).at(-1)!.props.onPress());
    const before = picked(RUSH_BID_VOTE_WORDS.passed);
    expect(before.filter(Boolean)).toHaveLength(1);

    await stepBack();
    // In the room is still the way picked, so no time is shown.
    expect(text()).toContain(START.room);
    expect(text()).not.toContain("8:00 PM");
    await press(START.enterResult);
    expect(picked(RUSH_BID_VOTE_WORDS.passed)).toEqual(before);

    // The picks would go with the sheet, so either step asks first.
    await stepBack();
    await press(CONTROL_WORDS.cancel);
    expect(text()).toContain(UNSAVED_CHANGES_WORDS.title);
  });

  it("stays open when the vote couldn't start", async () => {
    state.startVote.mockResolvedValue(null);
    chair();
    await draw();
    await press(/^More for/);
    await press(START.title);
    await press(START.start);
    expect(vi.mocked(useRouter)().push).not.toHaveBeenCalled();
    expect(text()).toContain(START.room);
  });

  it("enters the results of a vote held somewhere else, sending only the names picked", async () => {
    state.enterResults.mockResolvedValue(rushBidVoteFixture({ id: "v3" }));
    chair();
    await draw();
    await press(/^More for/);
    await press(START.title);
    await press(START.enterResult);
    // Nothing is picked yet, so nothing is sent.
    await press(START.save);
    expect(state.enterResults).not.toHaveBeenCalled();
    const passed = () => find(RUSH_BID_VOTE_WORDS.passed);
    const notPassed = () => find(RUSH_BID_VOTE_WORDS.notPassed);
    await act(async () => passed()[0]!.props.onPress());
    await act(async () => notPassed().at(-1)!.props.onPress());
    // A second press takes a pick back.
    await act(async () => passed()[0]!.props.onPress());
    await press(START.save);
    expect(state.enterResults).toHaveBeenCalledWith([
      { candidate_id: "p7", passed: false },
    ]);
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/bid-vote?vote=v3",
    );
  });
});

describe("the list's states", () => {
  it("draws its rows' shape while loading", async () => {
    state.pipeline = { data: undefined, isError: false, refetch: vi.fn() };
    await draw();
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === RUSH_BOARD_WORDS.loading,
      ).length,
    ).toBeGreaterThan(0);
    expect(text()).not.toContain(RUSH_TO_DO_WORDS.due);
  });

  it("says it couldn't load, and tries again", async () => {
    const refetch = vi.fn();
    state.pipeline = {
      data: undefined,
      isError: true,
      error: new TypeError("Network request failed"),
      isFetching: false,
      refetch,
    };
    await draw();
    expect(text()).toContain(RUSH_BOARD_WORDS.cantLoad);
    await press(/^Try again/);
    expect(refetch).toHaveBeenCalled();
  });

  it("says there are no prospects yet, with New prospect", async () => {
    state.pipeline = pipeline([]);
    await draw();
    expect(text()).toContain(EMPTY_PLACES.recruitment.line);
    // The empty place's own: the header's steps aside for it.
    expect(find(EMPTY_PLACES.recruitment.add)).toHaveLength(1);
  });

  it("goes back when the viewer's role or chapter can't use it", async () => {
    state.entry = entry([], { show: false, settled: true });
    await draw();
    // Opened by a link, with nothing behind it: the Chapter tab.
    expect(vi.mocked(useRouter)().replace).toHaveBeenCalledWith("/chapter");
    act(() => tree!.unmount());
    vi.mocked(vi.mocked(useRouter)().canGoBack).mockReturnValueOnce(true);
    await draw();
    expect(vi.mocked(useRouter)().back).toHaveBeenCalled();
  });

  it("waits for the reads before deciding", async () => {
    state.entry = entry(MEMBER, { show: false, settled: false });
    await draw();
    expect(vi.mocked(useRouter)().back).not.toHaveBeenCalled();
    expect(vi.mocked(useRouter)().replace).not.toHaveBeenCalled();
  });
});
