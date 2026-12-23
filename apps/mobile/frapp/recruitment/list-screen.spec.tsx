import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RushPipelineCandidate } from "@repo/hooks";
import type { RushPipelineAccess } from "@repo/hooks/rush-pipeline";

/**
 * Recruitment's list on the phone (#7500, 3G7; R14Phones phone 1,
 * R15Recruit's chair's phone board): Yours and Everyone with the three
 * sections, the chair's board and its Move to, Add a prospect behind
 * `rush:add` and the paid-write hold, the loading, failed and empty states,
 * and the "..."'s Sign-ups. What the sections and chips hold is
 * `@repo/hooks`' (`rushWorkSections`, `rushStageTabs`), each with its own
 * spec; here the reads are stand-ins and the rules are real.
 */
const state = vi.hoisted(() => ({
  entry: {} as Record<string, unknown>,
  pipeline: {} as Record<string, unknown>,
  hold: null as string | null,
  add: vi.fn(),
  move: vi.fn(),
  mark: vi.fn(),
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
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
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
  RUSH_WORK_SECTION_TITLES,
} from "@repo/hooks";
import {
  rushCandidateFixture,
  rushPipelineFixture,
  rushStageFixture,
} from "@repo/hooks/rush-fixtures";
import { rushPipelineAccess } from "@repo/hooks/rush-pipeline";
import { RUSH_CLOSED_REASON_LABELS, STATUS_WORDS } from "@repo/validation";
import {
  RecruitmentListScreen,
  resetRecruitmentViewForTests,
} from "@/frapp/recruitment/list-screen";
import { RECRUITMENT_LIST_WORDS as WORDS } from "@/frapp/recruitment/words";
import { FrappUi } from "@/frapp/ui/provider";
import { keptList } from "@/test/kept-list";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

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
  // On track: added today, the viewer's.
  candidate("p3", "Isaac Byrne", { owner_id: "me", owner_name: "Me" }),
  // On track, met, nobody's.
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  // Local noon, so "today" is the same day in every time zone.
  vi.setSystemTime(new Date(2026, 11, 10, 12));
  resetRecruitmentViewForTests();
  state.entry = entry(MEMBER);
  state.pipeline = pipeline();
  state.hold = null;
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
    await press(`${WORDS.everyone}, 4`);
    expect(keptList(tree!)).toBe("recruitment:everyone");
  });

  it("is titled in the chapter's word, with Yours and Everyone counting the open prospects", async () => {
    state.entry = entry(MEMBER, { term: "Rush" });
    await draw();
    expect(text()).toContain("Rush");
    expect(find(`${WORDS.yours}, 2`)).toHaveLength(1);
    expect(find(`${WORDS.everyone}, 4`)).toHaveLength(1);
    // Board is the chair's.
    expect(text()).not.toContain(RUSH_BOARD_WORDS.board);
  });

  it("lists Yours in Due, Going quiet and On track, each saying when it is empty", async () => {
    await draw();
    const shown = text();
    expect(shown.indexOf(RUSH_WORK_SECTION_TITLES.due)).toBeLessThan(
      shown.indexOf("Owen Bradley"),
    );
    expect(shown.indexOf(RUSH_WORK_SECTION_TITLES.quiet)).toBeLessThan(
      shown.indexOf(RUSH_WORK_SECTION_TITLES.onTrack),
    );
    expect(shown).toContain(WORDS.sectionEmpty.quiet);
    expect(shown.indexOf(RUSH_WORK_SECTION_TITLES.onTrack)).toBeLessThan(
      shown.indexOf("Isaac Byrne"),
    );
    // Someone else's prospects are under Everyone.
    expect(shown).not.toContain("Jonah Reeves");
    expect(shown).not.toContain("Felix Arnold");
  });

  it("lists everyone's open prospects under Everyone, and never a closed one", async () => {
    await draw();
    await press(/^Everyone/);
    const shown = text();
    expect(shown.indexOf(RUSH_WORK_SECTION_TITLES.quiet)).toBeLessThan(
      shown.indexOf("Jonah Reeves"),
    );
    expect(shown).toContain("Felix Arnold");
    expect(shown).toContain("Added by Finn Gallagher");
    expect(shown).not.toContain("Miles Cortez");
  });

  it("says who may be a duplicate on their row, after a follow-up that is due", async () => {
    state.pipeline = pipeline(
      PROSPECTS.map((each) =>
        each.id === "p1" || each.id === "p3"
          ? { ...each, possible_duplicate_id: "p4" }
          : each,
      ),
    );
    await draw();
    expect(
      find(new RegExp(`^Isaac Byrne, .*, ${STATUS_WORDS.duplicate}$`)),
    ).not.toHaveLength(0);
    expect(
      find(new RegExp(`^Owen Bradley, .*${STATUS_WORDS.duplicate}`)),
    ).toHaveLength(0);
  });

  it("keeps the view picked on this phone for the next visit", async () => {
    await draw();
    await press(/^Everyone/);
    act(() => tree!.unmount());
    await draw();
    expect(text()).toContain("Jonah Reeves");
  });

  it("falls back to a view the role has when the kept one isn't theirs", async () => {
    state.entry = entry(CHAIR);
    await draw();
    await press(RUSH_BOARD_WORDS.board);
    act(() => tree!.unmount());
    state.entry = entry(MEMBER);
    await draw();
    expect(find(RUSH_BOARD_WORDS.board)).toHaveLength(0);
    expect(text()).toContain(RUSH_WORK_SECTION_TITLES.due);
  });

  it("gives a role that can't own prospects Everyone alone", async () => {
    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    expect(find(/^Yours/)).toHaveLength(0);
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

  it('opens Sign-ups from the "..." for anyone who can see the list', async () => {
    state.entry = entry(["members:view", "rush:view"]);
    await draw();
    await press(/^More for/);
    await press(RUSH_BOARD_WORDS.signups);
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/recruitment-signups",
    );
  });
});

describe("the chair's board", () => {
  it("is a view only for a role with rush:manage", async () => {
    await draw();
    expect(find(RUSH_BOARD_WORDS.board)).toHaveLength(0);
    act(() => tree!.unmount());
    state.entry = entry(CHAIR);
    await draw();
    expect(find(RUSH_BOARD_WORDS.board)).toHaveLength(1);
  });

  it("shows one stage at a time from its chips, with Closed folded and its reasons", async () => {
    state.entry = entry(CHAIR);
    await draw();
    await press(RUSH_BOARD_WORDS.board);
    expect(find("New 3")).toHaveLength(1);
    expect(find("Met 1")).toHaveLength(1);
    expect(find("Closed 1")).toHaveLength(1);
    expect(text()).toContain("Owen Bradley");
    expect(text()).not.toContain("Felix Arnold");
    await press("Closed 1");
    expect(text()).toContain("Miles Cortez");
    expect(text()).toContain(RUSH_CLOSED_REASON_LABELS.not_interested);
    expect(text()).not.toContain("Owen Bradley");
    // Left and come back to, the board is on the stage it was left on (#8644).
    act(() => tree!.unmount());
    await draw();
    expect(text()).toContain("Miles Cortez");
  });

  it("puts someone given a bid, and someone who joined, on their own chips", async () => {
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
    // Bid given is still open work; joined isn't, and isn't closed either.
    expect(find(`${WORDS.everyone}, 3`)).toHaveLength(1);
    await press(RUSH_BOARD_WORDS.board);
    expect(find("New 2")).toHaveLength(1);
    expect(find("Closed 1")).toHaveLength(1);

    await press("Bid given 1");
    expect(text()).toContain("Bid given yesterday");
    await longPress(/^Isaac Byrne/);
    // Their stage is hidden while the bid stands, so only closing is offered.
    expect(find(`${RUSH_MOVE_WORDS.moveTo} Met`)).toHaveLength(0);
    expect(find(`${RUSH_MOVE_WORDS.moveTo} Passed`)).toHaveLength(1);

    await press("Joined 1");
    expect(text()).toContain("Joined today");
    expect(find(/^Felix Arnold/, "onLongPress")).toHaveLength(0);

    await press("Closed 1");
    expect(text()).toContain("Said no to a bid");
  });

  it("marks someone given a bid joined from the row's ring, then shows the chip that took its place", async () => {
    const given = (extra: Partial<RushPipelineCandidate> = {}) =>
      PROSPECTS.map((each) =>
        each.id === "p3"
          ? {
              ...each,
              bid_state: "extended" as const,
              bid_extended_at: new Date(2026, 11, 9, 20).toISOString(),
              ...extra,
            }
          : each,
      );
    state.pipeline = pipeline(given());
    state.entry = entry([...CHAIR, "rush:bid"]);
    await draw();
    await press(RUSH_BOARD_WORDS.board);
    expect(find(/^Mark joined/)).toHaveLength(0);
    await press("Bid given 1");
    await press("Mark joined: Isaac Byrne");
    expect(state.mark).toHaveBeenCalledWith("joined", {
      candidateId: "p3",
      byName: "Cole Hartman",
    });
    act(() => tree!.unmount());

    // Nobody is left under Bid given, so its chip goes.
    state.pipeline = pipeline(
      given({
        bid_state: "accepted",
        bid_answered_at: new Date(2026, 11, 10, 9).toISOString(),
      }),
    );
    await draw();
    expect(find(/^Bid given/)).toHaveLength(0);
    expect(text()).toContain("Joined today");
  });

  it("draws no ring for a role that can't mark bids", async () => {
    state.pipeline = pipeline(
      PROSPECTS.map((each) =>
        each.id === "p3" ? { ...each, bid_state: "extended" as const } : each,
      ),
    );
    state.entry = entry(CHAIR);
    await draw();
    await press(RUSH_BOARD_WORDS.board);
    await press("Bid given 1");
    expect(find(/^Mark joined/)).toHaveLength(0);
  });

  it("moves a prospect from a long press, asking why before closing", async () => {
    state.entry = entry(CHAIR);
    await draw();
    await press(RUSH_BOARD_WORDS.board);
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

  it("opens a prospect's moves from the row's visible \"...\" too (#7900)", async () => {
    state.entry = entry(CHAIR);
    await draw();
    await press(RUSH_BOARD_WORDS.board);
    await press("More for Isaac Byrne");
    await press(`${RUSH_MOVE_WORDS.moveTo} Met`);
    expect(state.move).toHaveBeenCalledWith(
      { candidateId: "p3", stage: "met", closedReason: undefined },
      expect.anything(),
    );
  });

  it("offers no Move to while the chapter's plan holds writes", async () => {
    state.entry = entry(CHAIR);
    state.hold = "Payment past due";
    await draw();
    await press(RUSH_BOARD_WORDS.board);
    expect(find(/^Isaac Byrne/, "onLongPress")).toHaveLength(0);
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

  it("is greyed while the chapter's plan holds writes", async () => {
    state.hold = "Payment past due";
    await draw();
    await press(/^New prospect/);
    expect(text()).not.toContain(RUSH_ADD_PROSPECT.commit);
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
    expect(text()).not.toContain(RUSH_WORK_SECTION_TITLES.due);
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

  it("says there are no prospects yet, with Add a prospect", async () => {
    state.pipeline = pipeline([]);
    await draw();
    expect(text()).toContain(RUSH_BOARD_WORDS.none);
    expect(find(RUSH_BOARD_WORDS.addOne)).toHaveLength(1);
  });

  it("goes back when the viewer's role or chapter can't use it", async () => {
    state.entry = entry([], { show: false, settled: true });
    await draw();
    // Opened by a link, with nothing behind it: the chapter's page.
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
