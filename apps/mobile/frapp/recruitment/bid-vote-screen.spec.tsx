import * as ExpoRouter from "expo-router";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  pickBidVoteName,
  rushBidVoteView,
  type RushBidVote,
  type RushBidVoteName,
  type RushBidVotePick,
} from "@repo/hooks/rush-bid-vote";
import type { useRushBidVoteNames } from "@repo/hooks/use-rush-bid-vote";

/**
 * The vote on bids on the phone (#7674, web's `bid-vote-page.spec.tsx` as a
 * screen): the stage a vote in the room draws, the list a day vote does, what
 * a voter and a runner may each press, who gave each answer, and the phone
 * kept awake. What each of them may see is `rushBidVoteView`'s, which runs for
 * real here; the reads and writes are stand-ins.
 */
const state = vi.hoisted(() => ({
  vote: null as RushBidVote | null,
  page: "ready" as "ready" | "loading" | "missing" | "failed",
  offline: false,
  onScreen: [] as (boolean | undefined)[],
  names: {} as ReturnType<typeof useRushBidVoteNames>,
  answer: vi.fn(),
  run: vi.fn(),
  tryAgain: vi.fn(),
  awake: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-keep-awake", async () => {
  const { useEffect } = await import("react");
  return {
    useKeepAwake: (tag: string) =>
      useEffect(() => {
        state.awake(tag, true);
        return () => state.awake(tag, false);
      }, [tag]),
  };
});
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-rush-bid-vote", async (importOriginal) => {
  const { useState } = await import("react");
  return {
    ...(await importOriginal<typeof import("@repo/hooks/use-rush-bid-vote")>()),
    useRushBidVotePage: ({ onScreen }: { onScreen?: boolean }) => {
      const [pick, setPick] = useState<RushBidVotePick | null>(null);
      state.onScreen.push(onScreen);
      return {
        state: state.page,
        view:
          state.page === "ready" && state.vote
            ? rushBidVoteView(state.vote, {
                now: new Date(2026, 11, 10, 12),
                viewerId: "me",
                pick,
                offline: state.offline,
              })
            : null,
        answer: state.answer,
        run: state.run,
        look: (nameId: string) => setPick(pickBidVoteName(state.vote!, nameId)),
        tryAgain: state.tryAgain,
      };
    },
    useRushBidVoteNames: (nameId: string | null) => ({
      ...state.names,
      tabs: nameId ? state.names.tabs : null,
    }),
  };
});

import { PHONE_PRESS_NAME_PROP } from "@repo/observability";
import { CONTROL_WORDS } from "@repo/validation";
import {
  RUSH_BID_VOTE_NAME_AT as AT,
  rushBidVoteFixture,
  rushBidVoteNameFixture,
} from "@repo/hooks/rush-fixtures";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { BidVoteScreen } from "./bid-vote-screen";

const { __blur, __refocus } = ExpoRouter as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

const name = (id: string, over: Partial<RushBidVoteName> = {}) =>
  rushBidVoteNameFixture({ id, candidate_id: `c-${id}`, ...over });

/** Three names in the room: one passed, one being voted on, one to come. */
const inTheRoom = (over: Partial<RushBidVote> = {}) =>
  rushBidVoteFixture({
    names: [
      name("n1", {
        ...AT.closed,
        display_name: "Graham Tse",
        yes_count: 39,
        no_count: 4,
        abstain_count: 1,
      }),
      name("n2", {
        display_name: "Joel Bergstrom",
        class_year: 2029,
        owner_id: "u2",
        owner_name: "Brandon Yee",
        rating_average: 4.5,
        rating_count: 14,
        voted: 31,
      }),
      name("n3", { ...AT.waiting, display_name: "Kai Nakamura" }),
    ],
    ...over,
  });

const forADay = (over: Partial<RushBidVote> = {}) =>
  rushBidVoteFixture({
    mode: "until",
    closes_at: new Date(2026, 11, 11, 20).toISOString(),
    names: [
      name("n1", { display_name: "Graham Tse", viewer_answer: "yes" }),
      name("n2", { display_name: "Joel Bergstrom" }),
      name("n3", { display_name: "Kai Nakamura" }),
    ],
    ...over,
  });

let tree: ReactTestRenderer | undefined;
const draw = async (vote: RushBidVote | null) => {
  state.vote = vote;
  await act(async () => {
    tree = create(
      <FrappUi>
        <BidVoteScreen voteId="v1" />
      </FrappUi>,
    );
  });
};
const again = async (vote: RushBidVote) => {
  state.vote = vote;
  await act(async () => {
    tree!.update(
      <FrappUi>
        <BidVoteScreen voteId="v1" />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const { find, press } = pressByLabel(() => tree!);
/** The answers on screen, in order, with what is picked and recorded. */
const pills = () =>
  tree!.root
    .findAll(
      (node) =>
        node.props.accessibilityRole === "radio" &&
        typeof node.props.onPress === "function",
    )
    .map((node) => ({
      label: node.props.accessibilityLabel as string,
      picked: node.props.accessibilityState?.checked as boolean,
      node,
    }));

beforeEach(() => {
  vi.clearAllMocks();
  state.page = "ready";
  state.offline = false;
  state.onScreen = [];
  state.names = { tabs: null, failed: false, tryAgain: vi.fn() };
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a vote in the room", () => {
  it("fills the screen with the name being voted on", async () => {
    await draw(inTheRoom());
    const shown = text();
    expect(shown).toContain(`${WORDS.title} · ${WORDS.place(2, 3)}`);
    for (const words of [
      "Joel Bergstrom",
      WORDS.classOf(2029),
      WORDS.prospectOf("Brandon Yee"),
      "4.5",
      WORDS.ratingFrom(14),
      WORDS.seenBy.nobody,
      WORDS.toPass(67),
      WORDS.quorum(24),
      WORDS.haveVoted(31, 47),
    ]) {
      expect(shown).toContain(words);
    }
    expect(shown).not.toContain("Kai Nakamura");
  });

  it("gives a voter the three answers and none of a runner's controls", async () => {
    await draw(inTheRoom());
    expect(pills().map(({ label }) => label)).toEqual(["Yes", "No", "Abstain"]);
    for (const label of [WORDS.close, WORDS.skip, /^More for/]) {
      expect(find(label)).toHaveLength(0);
    }
    await act(async () => pills()[1]!.node.props.onPress());
    expect(state.answer).toHaveBeenCalledTimes(1);
    const [stage, answer] = state.answer.mock.calls[0]!;
    expect(stage.nameId).toBe("n2");
    expect(answer).toBe("no");
  });

  it("gives no answers to somebody who runs the vote and isn't a voter", async () => {
    const vote = inTheRoom({ viewer_runs: true });
    await draw({
      ...vote,
      names: vote.names.map((each) => ({ ...each, viewer_can_answer: false })),
    });
    expect(pills()).toHaveLength(0);
    expect(find(WORDS.close)).not.toHaveLength(0);
  });

  it("says no count and opens no names while voting, whatever was sent", async () => {
    const vote = inTheRoom({ viewer_runs: true });
    await draw({
      ...vote,
      names: vote.names.map((each) =>
        each.id === "n2"
          ? {
              ...each,
              names_seen_by: "everyone",
              viewer_sees_names: true,
              yes_count: 28,
              no_count: 3,
              abstain_count: 0,
            }
          : each,
      ),
    });
    expect(text()).not.toMatch(/\d+ yes/);
    expect(find(WORDS.whoVoted)).toHaveLength(0);
  });

  it("closes and skips from the bar, and waits for the quorum", async () => {
    await draw(inTheRoom({ viewer_runs: true }));
    await press(WORDS.close);
    expect(state.run).toHaveBeenLastCalledWith({ do: "close", nameId: "n2" });
    await press(WORDS.skip);
    expect(state.run).toHaveBeenLastCalledWith({ do: "skip", nameId: "n2" });

    const vote = inTheRoom({ viewer_runs: true });
    state.run.mockClear();
    await again({
      ...vote,
      names: vote.names.map((each) =>
        each.id === "n2" ? { ...each, voted: 12 } : each,
      ),
    });
    await press(WORDS.close);
    expect(state.run).not.toHaveBeenCalled();
    expect(text()).toContain(WORDS.quorumIs(24));
  });

  it("says what came of a name, with its count behind a lock, and goes on to the next", async () => {
    const vote = inTheRoom({ viewer_runs: true });
    const [passed, open, waiting] = vote.names;
    await draw({
      ...vote,
      names: [
        passed!,
        {
          ...open!,
          ...AT.closed,
          result: "not_passed",
          yes_count: 9,
          no_count: 30,
          abstain_count: 0,
        },
        waiting!,
      ],
    });
    expect(text()).toContain(WORDS.notPassed);
    expect(text()).toContain(WORDS.count(9, 30));
    expect(find(WORDS.whoVoted)).toHaveLength(0);
    await press(WORDS.next("Kai Nakamura"));
    expect(state.run).toHaveBeenLastCalledWith({ do: "open", nameId: "n3" });
    await press(WORDS.again);
    expect(state.run).toHaveBeenLastCalledWith({ do: "open", nameId: "n2" });
  });

  it("lists every name from its title, and shows the one picked", async () => {
    const vote = inTheRoom({ viewer_runs: true });
    await draw({
      ...vote,
      names: [
        vote.names[0]!,
        { ...vote.names[1]!, status: "skipped", viewer_can_answer: false },
        { ...vote.names[2]!, ...name("n3", { display_name: "Kai Nakamura" }) },
      ],
    });
    expect(text()).toContain(WORDS.place(3, 3));
    await press(WORDS.bidReady);
    expect(find(`Graham Tse, ${WORDS.passed}`)).not.toHaveLength(0);
    expect(find(`Kai Nakamura, ${WORDS.voting}`)).not.toHaveLength(0);
    await press(/^Joel Bergstrom/);
    expect(text()).toContain(WORDS.place(2, 3));
    // Another name is open, so this one waits.
    await press(WORDS.open);
    expect(state.run).not.toHaveBeenCalled();
    expect(text()).toContain(WORDS.otherOpen);
  });

  it("ends from the menu, asking once", async () => {
    await draw(inTheRoom({ viewer_runs: true }));
    await press(/^More for/);
    await press(WORDS.end);
    expect(text()).toContain(WORDS.endTitle);
    expect(state.run).not.toHaveBeenCalled();
    await press(CONTROL_WORDS.cancel);
    expect(text()).not.toContain(WORDS.endTitle);
    await press(/^More for/);
    await press(WORDS.end);
    await act(async () => find(WORDS.end).at(-1)!.props.onPress());
    expect(state.run).toHaveBeenCalledTimes(1);
    expect(state.run).toHaveBeenCalledWith({ do: "end", voteId: "v1" });
    expect(text()).not.toContain(WORDS.endTitle);
  });
});

describe("a vote open for a day", () => {
  it("answers down the list, changing any answer", async () => {
    await draw(forADay());
    expect(text()).toContain(`${WORDS.title} · ${WORDS.left(2)}`);
    expect(text()).toContain("Until 8:00 PM tomorrow");
    const drawn = pills();
    expect(drawn).toHaveLength(9);
    expect(drawn.filter((pill) => pill.picked)).toHaveLength(1);
    expect(drawn[0]!.picked).toBe(true);
    await act(async () => drawn[1]!.node.props.onPress());
    await act(async () => drawn[8]!.node.props.onPress());
    expect(
      state.answer.mock.calls.map(([row, answer]) => [row.nameId, answer]),
    ).toEqual([
      ["n1", "no"],
      ["n3", "abstain"],
    ]);
  });

  it("closes only after asking, and never for a voter", async () => {
    await draw(forADay());
    expect(find(/^More for/)).toHaveLength(0);
    await again(forADay({ viewer_runs: true }));
    await press(/^More for/);
    await press(WORDS.close);
    expect(text()).toContain(WORDS.closeMany(3));
    expect(state.run).not.toHaveBeenCalled();
    await act(async () => find(WORDS.close).at(-1)!.props.onPress());
    expect(state.run).toHaveBeenCalledWith({ do: "closeDay", voteId: "v1" });
  });

  it("offers another day only to a runner, when a name fell short", async () => {
    const short = forADay({
      names: [
        name("n1", {
          ...AT.closed,
          display_name: "Graham Tse",
          names_seen_by: "everyone",
          viewer_sees_names: true,
          yes_count: 30,
          no_count: 2,
          abstain_count: 0,
        }),
        name("n2", { ...AT.short, display_name: "Joel Bergstrom", voted: 19 }),
      ],
    });
    await draw(short);
    expect(text()).toContain(WORDS.voted(19, 47));
    expect(text()).toContain(WORDS.count(30, 2));
    expect(find(WORDS.extend)).toHaveLength(0);
    expect(find(/^More for/)).toHaveLength(0);

    await again({ ...short, viewer_runs: true });
    await press(WORDS.extend);
    expect(state.run).toHaveBeenCalledWith({ do: "extend", voteId: "v1" });
    await press(/^More for/);
    await press(WORDS.endWithout);
    expect(text()).toContain(WORDS.endOne("Joel Bergstrom"));
  });

  it("draws one name as a stage, with too few votes on its bar", async () => {
    await draw(
      forADay({
        viewer_runs: true,
        names: [
          name("n1", {
            ...AT.short,
            display_name: "Joel Bergstrom",
            voted: 19,
          }),
        ],
      }),
    );
    expect(text()).toContain(WORDS.tooFew);
    expect(text()).toContain(WORDS.quorum(24));
    expect(find(WORDS.extend)).not.toHaveLength(0);
    expect(find(WORDS.endWithout)).not.toHaveLength(0);
  });

  it("draws a result entered from somewhere else with no rules of its own", async () => {
    await draw(
      rushBidVoteFixture({
        mode: "outside",
        status: "ended",
        names: [
          name("n1", {
            ...AT.waiting,
            ...AT.closed,
            display_name: "Graham Tse",
          }),
          name("n2", {
            ...AT.waiting,
            ...AT.closed,
            result: "not_passed",
            display_name: "Joel Bergstrom",
          }),
        ],
      }),
    );
    expect(text()).toContain(WORDS.passed);
    expect(text()).toContain(WORDS.notPassed);
    expect(text()).not.toContain(WORDS.seenBy.nobody);
    expect(text()).not.toMatch(/\d+ yes|% to pass/);
  });
});

describe("the secret ballot", () => {
  it.each([
    ["in the room", inTheRoom],
    ["for a day", forADay],
  ])("records every answer under one name %s", async (_where, vote) => {
    await draw(vote());
    // The press is tagged on the control itself, under the button that has it.
    const recorded = pills().flatMap(({ node }) =>
      [node, ...node.findAll(() => true)]
        .map((each) => each.props[PHONE_PRESS_NAME_PROP] as string | undefined)
        .filter((tag) => tag !== undefined),
    );
    expect(recorded.length).toBeGreaterThanOrEqual(3);
    expect(new Set(recorded)).toEqual(new Set([RUSH_BID_VOTE_ANSWER_TRACK]));
  });
});

describe("who voted", () => {
  const seen = (over: Partial<RushBidVoteName> = {}) =>
    forADay({
      names: [
        name("n1", {
          ...AT.closed,
          names_seen_by: "everyone",
          viewer_sees_names: true,
          yes_count: 2,
          no_count: 0,
          abstain_count: 0,
          ...over,
        }),
        name("n2", { display_name: "Joel Bergstrom" }),
      ],
    });

  it("opens the people behind each answer", async () => {
    state.names.tabs = [
      {
        answer: "yes",
        label: "Yes 2",
        people: [
          { user_id: "u1", display_name: "Cole Bennett" },
          { user_id: "u2", display_name: "Theo Lang" },
        ],
      },
      { answer: "no", label: "No 0", people: [] },
    ];
    await draw(seen());
    expect(text()).not.toContain("Cole Bennett");
    await press(WORDS.whoVoted);
    expect(text()).toContain("Cole Bennett");
    expect(text()).toContain("Theo Lang");
    await press("No 0");
    expect(text()).toContain(WORDS.nobody);
    expect(text()).not.toContain("Cole Bennett");
  });

  it("says when they couldn't be read, and tries again", async () => {
    state.names = { tabs: null, failed: true, tryAgain: vi.fn() };
    await draw(seen());
    await press(WORDS.whoVoted);
    expect(text()).toContain(WORDS.namesFailed);
    await press(/^Try again/);
    expect(state.names.tryAgain).toHaveBeenCalled();
  });
});

describe("the screen's own states", () => {
  it("says a vote that is gone, or not theirs, isn't available", async () => {
    state.page = "missing";
    await draw(null);
    expect(text()).toContain(WORDS.unavailable);
  });

  it("says it couldn't load, and tries again", async () => {
    state.page = "failed";
    await draw(null);
    expect(text()).toContain(WORDS.failed.load);
    await press(/^Try again/);
    expect(state.tryAgain).toHaveBeenCalled();
  });

  it("draws its shape while it loads", async () => {
    state.page = "loading";
    await draw(null);
    expect(text()).not.toContain(WORDS.unavailable);
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === WORDS.title,
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe("a phone waiting on the room", () => {
  afterEach(() => act(() => __refocus()));

  it("stays awake while the vote is in the room and in front, and no longer", async () => {
    await draw(inTheRoom());
    expect(state.awake.mock.calls).toEqual([["bid-vote", true]]);
    await act(async () => __blur());
    expect(state.awake).toHaveBeenLastCalledWith("bid-vote", false);
    expect(state.onScreen.at(-1)).toBe(false);
    await act(async () => __refocus());
    expect(state.awake).toHaveBeenLastCalledWith("bid-vote", true);
    await again(inTheRoom({ status: "ended" }));
    expect(state.awake).toHaveBeenLastCalledWith("bid-vote", false);
  });

  it("may sleep through a day vote", async () => {
    await draw(forADay());
    expect(state.awake).not.toHaveBeenCalled();
  });
});
