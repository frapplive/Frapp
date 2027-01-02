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
import type { useRushBidVoteAbout } from "@repo/hooks/rush-bid-vote-about";
import type {
  RushBidVoteAsked,
  RushBidVotePage,
  useRushBidVoteNames,
  useRushBidVotePage,
} from "@repo/hooks/use-rush-bid-vote";

/**
 * The vote on bids on the phone (#7674, web's `bid-vote-page.spec.tsx` as a
 * screen): one person at a time, in the room and through a vote open for a
 * while, then everybody in a list, what a voter and a runner may each press, who gave each answer, and the phone
 * kept awake. What each of them may see is `rushBidVoteView`'s, which runs for
 * real here; the reads and writes are stand-ins, and so is which question is
 * up (`useRushBidVotePage` has its own spec).
 */
const state = vi.hoisted(() => ({
  vote: null as RushBidVote | null,
  page: "ready" as "ready" | "loading" | "missing" | "failed",
  offline: false,
  asked: {} as Partial<Parameters<typeof useRushBidVotePage>[0]>,
  onScreen: [] as (boolean | undefined)[],
  hold: null as string | null,
  modules: "ready" as "ready" | "loading" | "offline" | "error",
  recruitment: true,
  readModules: vi.fn(),
  names: {} as ReturnType<typeof useRushBidVoteNames>,
  answer: vi.fn(),
  run: vi.fn(),
  tryAgain: vi.fn(),
  awake: vi.fn(),
  /** What `useRushBidVoteAbout` reads of whoever is up. */
  about: {} as ReturnType<typeof useRushBidVoteAbout>,
  aboutAsked: {} as Parameters<typeof useRushBidVoteAbout>[0],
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
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
  useChapterModules: () => ({
    status: state.modules,
    isEnabled: (key: string) => key !== "rush" || state.recruitment,
    retry: state.readModules,
  }),
}));
vi.mock("@/lib/notifications/use-bid-vote-live", () => ({
  attachBidVote: () => () => undefined,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("@repo/hooks/rush-bid-vote-about", () => ({
  useRushBidVoteAbout: (asked: Parameters<typeof useRushBidVoteAbout>[0]) => {
    state.aboutAsked = asked;
    return state.about;
  },
}));
vi.mock("@repo/hooks/use-rush-bid-vote", async (importOriginal) => {
  const { useState } = await import("react");
  return {
    ...(await importOriginal<typeof import("@repo/hooks/use-rush-bid-vote")>()),
    useRushBidVotePage: (
      options: Parameters<typeof useRushBidVotePage>[0],
    ): RushBidVotePage => {
      const [pick, setPick] = useState<RushBidVotePick | null>(null);
      const [asking, setAsking] = useState<string | null>(null);
      state.asked = options;
      state.onScreen.push(options.onScreen);
      const view =
        options.voteId && state.page === "ready" && state.vote
          ? rushBidVoteView(state.vote, {
              now: new Date(2026, 11, 10, 12),
              viewerId: "me",
              pick,
              offline: state.offline,
            })
          : null;
      const asked =
        [view?.headerAction, ...(view?.actions ?? [])].find(
          (action): action is RushBidVoteAsked =>
            !!action?.confirm && action.key === asking,
        ) ?? null;
      return {
        state: options.voteId ? state.page : "missing",
        view,
        answer: state.answer,
        ask: (action) => {
          if (action.disabled) return;
          if (action.confirm) setAsking(action.key);
          else state.run(action.step);
        },
        asked,
        cancel: () => setAsking(null),
        confirm: () => {
          setAsking(null);
          state.run(asked!.step);
        },
        look: (nameId) => setPick(pickBidVoteName(state.vote!, nameId)),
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
import { RUSH_BOARD_WORDS } from "@repo/hooks";
import { RUSH_PROSPECT_WORDS } from "@repo/hooks/rush-prospect";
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
import { attachBidVote } from "@/lib/notifications/use-bid-vote-live";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { Sheet, SheetList } from "@repo/ui/phone/sheet";
import { dismissToast, Toaster } from "@repo/ui/phone/toast";
import { color } from "@repo/theme/phone";
import { AnswerPills } from "@repo/ui/phone/answer-pills";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { BidVoteNamesSheet } from "./bid-vote-names-sheet";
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
const draw = async (vote: RushBidVote | null, voteId: string | null = "v1") => {
  state.vote = vote;
  await act(async () => {
    tree = create(
      <FrappUi>
        <BidVoteScreen voteId={voteId} />
        <Toaster />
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
        <Toaster />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const { find, press } = pressByLabel(() => tree!);
/** What the screen asks of the bar; `null` when it leaves it out. */
const bar = () => tree!.root.findByType(Screen).props.bar;
/** What a pressed control says it's waiting on, or a menu's row reads. */
const heldBecause = async (label: string | RegExp, why: string) => {
  await press(label);
  expect(text()).toContain(why);
};
/** The answers on screen, in order, with what is picked and recorded. */
const pills = () =>
  tree!.root
    .findAllByType(AnswerPills)
    .flatMap((pills) =>
      pills.findAll(
        (node) =>
          node.props.accessibilityRole === "button" &&
          typeof node.props.onPress === "function",
      ),
    )
    .map((node) => ({
      label: node.props.accessibilityLabel as string,
      picked: node.props.accessibilityState?.selected as boolean,
      node,
    }));

beforeEach(() => {
  vi.clearAllMocks();
  state.page = "ready";
  state.offline = false;
  state.hold = null;
  state.modules = "ready";
  state.recruitment = true;
  state.onScreen = [];
  state.names = { tabs: null, voteId: null, failed: false, tryAgain: vi.fn() };
  state.about = {
    notes: [],
    showAll: null,
    facts: [],
    loading: false,
    loadingNotes: false,
    failed: null,
    tryAgain: vi.fn(),
  };
});
afterEach(() => {
  act(() => {
    dismissToast();
    tree?.unmount();
  });
  tree = undefined;
});

describe("a vote in the room", () => {
  it("fills the screen with the name being voted on", async () => {
    await draw(inTheRoom());
    const shown = text();
    for (const words of [
      "Bid vote, 2 of 3",
      "Joel Bergstrom",
      "Brandon's prospect · Class of 2029",
      "4.5",
      "from 14 ratings",
      "Your vote is anonymous.",
      "24 needed",
      WORDS.haveVoted(31, 47),
    ]) {
      expect(shown).toContain(words);
    }
    expect(shown).not.toContain("Kai Nakamura");
  });

  it("gives a voter the three answers and none of a runner's controls", async () => {
    await draw(inTheRoom());
    expect(pills().map(({ label }) => label)).toEqual(["No", "Abstain", "Yes"]);
    for (const label of [WORDS.close, WORDS.skip, /^More for/]) {
      expect(find(label)).toHaveLength(0);
    }
    await act(async () => pills()[0]!.node.props.onPress());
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

  it("closes at once from the bar, and asks before a skip throws votes away", async () => {
    await draw(inTheRoom({ viewer_runs: true }));
    await press(WORDS.close);
    expect(state.run).toHaveBeenLastCalledWith({ do: "close", nameId: "n2" });

    state.run.mockClear();
    await press(WORDS.skip);
    expect(text()).toContain(WORDS.skipTitle("Joel Bergstrom"));
    expect(text()).toContain(WORDS.skipBody(31));
    expect(state.run).not.toHaveBeenCalled();
    await act(async () => find(WORDS.skip).at(-1)!.props.onPress());
    expect(state.run).toHaveBeenCalledExactlyOnceWith({
      do: "skip",
      nameId: "n2",
    });
    expect(text()).not.toContain(WORDS.skipTitle("Joel Bergstrom"));
  });

  it("waits for the quorum to close", async () => {
    await draw(inTheRoom({ viewer_runs: true }));
    const vote = inTheRoom({ viewer_runs: true });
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

  it("says what came of a name, and who reads its count, and goes on to the next", async () => {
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
    expect(text()).toContain(WORDS.hushed);
    expect(find(WORDS.whoVoted)).toHaveLength(0);
    await press(WORDS.next);
    expect(state.run).toHaveBeenLastCalledWith({ do: "open", nameId: "n3" });
    // A second vote throws the result away, so it asks.
    state.run.mockClear();
    await press(WORDS.again);
    expect(text()).toContain(WORDS.againTitle("Joel Bergstrom"));
    expect(state.run).not.toHaveBeenCalled();
    await act(async () => find(WORDS.again).at(-1)!.props.onPress());
    expect(state.run).toHaveBeenCalledExactlyOnceWith({
      do: "open",
      nameId: "n2",
    });
  });

  it("says nothing of who reads a count every member does", async () => {
    await draw(
      inTheRoom({
        names: [
          name("n1", {
            ...AT.closed,
            names_seen_by: "everyone",
            viewer_sees_names: true,
            yes_count: 39,
            no_count: 4,
            abstain_count: 1,
          }),
        ],
      }),
    );
    expect(text()).toContain(WORDS.count(39, 4, 1));
    expect(text()).not.toContain(WORDS.hushed);
  });

  it("says a name is still to come before it is opened", async () => {
    await draw(
      inTheRoom({
        names: [name("n3", { ...AT.waiting, display_name: "Kai Nakamura" })],
      }),
    );
    expect(text()).toContain("Kai Nakamura");
    expect(text()).toContain(WORDS.notOpenYet);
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
    await press("Bid vote, 3 of 3");
    expect(find(`Graham Tse, ${WORDS.passed}`)).not.toHaveLength(0);
    expect(find(`Kai Nakamura, ${WORDS.voting}`)).not.toHaveLength(0);
    expect(find(`Joel Bergstrom, ${WORDS.skipped}`)).not.toHaveLength(0);
    await press(/^Joel Bergstrom/);
    expect(text()).toContain("Bid vote, 2 of 3");
    // Another name is open, so this one waits.
    await press(WORDS.open);
    expect(state.run).not.toHaveBeenCalled();
    expect(text()).toContain(WORDS.otherOpen);
  });

  it("opens its list on the name being voted on, however long it is", async () => {
    const vote = inTheRoom();
    await draw({
      ...vote,
      names: Array.from({ length: 24 }, (_, index) =>
        name(`n${index}`, {
          ...(index === 19 ? {} : AT.waiting),
          display_name: `Sample ${index + 1}`,
        }),
      ),
    });
    await press("Bid vote, 20 of 24");
    expect(tree!.root.findByType(SheetList).props.opensAt).toBe(19);
  });

  it("ends from its button in the header, asking once", async () => {
    await draw(inTheRoom({ viewer_runs: true }));
    await press(WORDS.end);
    expect(text()).toContain(WORDS.endTitle);
    expect(state.run).not.toHaveBeenCalled();
    await press(CONTROL_WORDS.cancel);
    expect(text()).not.toContain(WORDS.endTitle);
    await press(WORDS.end);
    await act(async () => find(WORDS.end).at(-1)!.props.onPress());
    expect(state.run).toHaveBeenCalledTimes(1);
    expect(state.run).toHaveBeenCalledWith({ do: "end", voteId: "v1" });
    expect(text()).not.toContain(WORDS.endTitle);
  });
});

describe("a vote open for a day", () => {
  const answered = (over: Partial<RushBidVote> = {}) => {
    const vote = forADay(over);
    return {
      ...vote,
      names: vote.names.map((each) => ({
        ...each,
        voted: 31,
        viewer_answer: each.viewer_answer ?? ("abstain" as const),
      })),
    };
  };

  it("takes a voter through whoever is left, with the bar out of the way", async () => {
    await draw(forADay());
    for (const words of [
      "Bid vote, 2 of 3",
      "Joel Bergstrom",
      "Closes tomorrow at\u00a08:00\u00a0PM.",
    ]) {
      expect(text()).toContain(words);
    }
    expect(text()).not.toContain("Graham Tse");
    expect(bar()).toBeNull();
    expect(pills().map(({ picked }) => picked)).toEqual([false, false, false]);
    await act(async () => pills()[2]!.node.props.onPress());
    const [on, answer] = state.answer.mock.calls[0]!;
    expect([on.nameId, answer]).toEqual(["n2", "yes"]);
  });

  it("goes back to somebody answered, who can be answered again or moved on from", async () => {
    await draw(forADay());
    await press("Bid vote, 2 of 3");
    await press(/^Graham Tse/);
    expect(pills().map(({ picked }) => picked)).toEqual([false, false, true]);
    await act(async () => pills()[2]!.node.props.onPress());
    expect(state.answer).toHaveBeenCalledTimes(1);
  });

  it("lists everybody once each is answered, and changes one from its card", async () => {
    await draw(answered());
    expect(text()).toContain(WORDS.everyone);
    expect(text()).toContain(
      "You can change an answer until tomorrow at 8:00 PM.",
    );
    // How many have voted is a runner's to read here.
    expect(text()).not.toContain(WORDS.voted(31, 47));
    await act(async () =>
      find("Graham Tse, Yes")
        .at(-1)!
        .props.onPress({
          nativeEvent: { pageX: 0, pageY: 0 },
        }),
    );
    await press("No");
    const [on, answer] = state.answer.mock.calls[0]!;
    expect([on.nameId, answer]).toEqual(["n1", "no"]);
  });

  it("shows a runner how many have voted beside their own answers", async () => {
    await draw(answered({ viewer_runs: true }));
    expect(text().split(WORDS.voted(31, 47))).toHaveLength(4);
  });

  it("closes only after asking, and never for a voter", async () => {
    await draw(forADay());
    expect(find(WORDS.close)).toHaveLength(0);
    expect(find(/^More for/)).toHaveLength(0);
    const running = forADay({ viewer_runs: true });
    const [first, ...rest] = running.names;
    await again({
      ...running,
      names: [
        { ...first!, voted: 12 },
        ...rest.map((each) => ({ ...each, voted: 31 })),
      ],
    });
    await press(WORDS.close);
    expect(text()).toContain(WORDS.closeMany(3, 1));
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
    expect(text()).toContain(WORDS.tooFewOf(19, 24));
    expect(text()).toContain(WORDS.count(30, 2));
    expect(find(WORDS.extend)).toHaveLength(0);
    expect(find(WORDS.endWithout)).toHaveLength(0);
    expect(find(/^More for/)).toHaveLength(0);

    await again({ ...short, viewer_runs: true });
    await press(WORDS.extend);
    expect(state.run).toHaveBeenCalledWith({ do: "extend", voteId: "v1" });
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
    expect(text()).toContain("24 needed");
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
    expect(text()).not.toMatch(/anonymous|\d+ yes|to pass/);
  });
});

describe("a chapter whose plan holds paid writes", () => {
  beforeEach(() => (state.hold = "Payment past due"));

  it("greys a runner's controls in the room, each with why", async () => {
    await draw(inTheRoom({ viewer_runs: true }));
    await heldBecause(WORDS.close, "Payment past due");
    await press(WORDS.skip);
    expect(text()).not.toContain(WORDS.skipTitle("Joel Bergstrom"));
    await heldBecause(/^More for/, "Payment past due");
    await press(new RegExp(`^${WORDS.end}`));
    expect(text()).not.toContain(WORDS.endTitle);
    expect(state.run).not.toHaveBeenCalled();
  });

  it("greys what comes after a result too", async () => {
    const vote = inTheRoom({ viewer_runs: true });
    await draw({ ...vote, names: [vote.names[0]!, vote.names[2]!] });
    await heldBecause(WORDS.next, "Payment past due");
    expect(state.run).not.toHaveBeenCalled();
  });

  it("greys another day", async () => {
    await draw(
      forADay({
        viewer_runs: true,
        names: [
          name("n1", { ...AT.closed, display_name: "Graham Tse" }),
          name("n2", { ...AT.short, display_name: "Joel Bergstrom" }),
        ],
      }),
    );
    await heldBecause(WORDS.extend, "Payment past due");
    expect(state.run).not.toHaveBeenCalled();
  });

  it("still takes a voter's answer", async () => {
    await draw(inTheRoom());
    await act(async () => pills()[0]!.node.props.onPress());
    expect(state.answer).toHaveBeenCalledTimes(1);
  });
});

it("says what couldn't be done, until the page says it is over", async () => {
  await draw(inTheRoom());
  await act(async () => state.asked.tell!(WORDS.failed.answer, "failed"));
  expect(text()).toContain(WORDS.failed.answer);
  await act(async () => state.asked.untell!());
  expect(text()).not.toContain(WORDS.failed.answer);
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
        name("n2", { ...AT.closed, display_name: "Joel Bergstrom" }),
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
    await press(/^Owen Bradley/);
    expect(text()).toContain("Cole Bennett");
    expect(text()).toContain("Theo Lang");
    // Every answer is there at once, one under the other.
    expect(text().indexOf("Theo Lang")).toBeLessThan(text().indexOf("No 0"));
    // An answer nobody gave says so, as web's does.
    expect(text()).toContain(WORDS.nobody);
  });

  it("names whose vote it is", async () => {
    await draw(seen({ display_name: "Graham Tse" }));
    const sheet = () => tree!.root.findByType(BidVoteNamesSheet);
    expect(sheet().findAllByType("Text" as never)).toHaveLength(0);
    await press(/^Graham Tse/);
    expect(sheet().findByType(Sheet).props).toMatchObject({
      title: WORDS.whoVoted,
      meta: "Graham Tse",
    });
  });

  it("opens from the card of somebody whose names the viewer reads", async () => {
    await draw(seen());
    expect(
      find(`Owen Bradley, ${WORDS.passed}. ${WORDS.count(2, 0)}`),
    ).not.toHaveLength(0);
    expect(find(/^Joel Bergstrom/)).toHaveLength(0);
  });

  it("opens from the stage too, for one voted on alone", async () => {
    const vote = seen();
    await draw({ ...vote, names: [vote.names[0]!] });
    expect(find(WORDS.whoVoted)).not.toHaveLength(0);
  });

  it("says who reads a count only officers do, over the list", async () => {
    await draw(seen());
    expect(text()).not.toContain(WORDS.hushed);
    await again({ ...seen({ names_seen_by: "runner" }), viewer_runs: true });
    expect(text()).toContain(WORDS.count(2, 0));
    expect(text()).toContain(WORDS.hushed);
  });

  it("says when they couldn't be read, and tries again", async () => {
    state.names = { tabs: null, voteId: null, failed: true, tryAgain: vi.fn() };
    await draw(seen());
    await press(/^Owen Bradley/);
    expect(text()).toContain(WORDS.namesFailed);
    await press(/^Try again/);
    expect(state.names.tryAgain).toHaveBeenCalled();
  });
});

describe("what the chapter knows of whoever is up", () => {
  const said = (id: string) => ({
    id,
    name: "Cole Bennett",
    src: null,
    tint: { fill: color.fillControl, text: color.text },
    day: "November 30",
    words: `Note ${id}`,
  });

  it("shows what members say and how lately anyone was in touch", async () => {
    const show = vi.fn();
    state.about = {
      ...state.about,
      notes: [said("a"), said("b")],
      showAll: { label: "Show all 5", show },
      facts: [{ key: "last", words: "Last contact November 30" }],
    };
    await draw(forADay());
    for (const words of ["Note a", "Note b", "Last contact November 30"]) {
      expect(text()).toContain(words);
    }
    expect(state.aboutAsked.name?.candidateId).toBe("c-n2");
    // Whoever comes after is read ahead.
    expect(state.aboutAsked.upNext?.candidateId).toBe("c-n3");
    await press("Show all 5");
    expect(show).toHaveBeenCalledTimes(1);
  });

  it("says the notes are on their way, and still takes an answer", async () => {
    state.about = { ...state.about, loadingNotes: true };
    await draw(forADay());
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === RUSH_PROSPECT_WORDS.loadingNotes,
      ),
    ).not.toHaveLength(0);
    expect(find("Yes")).not.toHaveLength(0);
  });

  it("says what couldn't be read, and still takes an answer", async () => {
    state.about = { ...state.about, failed: WORDS.failed.about };
    await draw(forADay());
    expect(text()).toContain(WORDS.failed.about);
    await press(/^Try again/);
    expect(state.about.tryAgain).toHaveBeenCalledTimes(1);
    expect(pills()).toHaveLength(3);
  });
});

describe("the screen's own states", () => {
  it("says a vote that is gone, or not theirs, isn't available", async () => {
    state.page = "missing";
    await draw(null);
    expect(text()).toContain(WORDS.unavailable);
  });

  it("says the same for an address with no vote in it, with a way back", async () => {
    await draw(null, null);
    expect(text()).toContain(WORDS.title);
    expect(text()).toContain(WORDS.unavailable);
    expect(find(CONTROL_WORDS.back)).not.toHaveLength(0);
  });

  it("says Recruitment is off, and reads no vote", async () => {
    state.recruitment = false;
    await draw(inTheRoom());
    expect(text()).toContain(RUSH_BOARD_WORDS.off("Recruitment"));
    expect(text()).not.toContain("Joel Bergstrom");
    expect(state.asked.voteId).toBeNull();
    expect(find(CONTROL_WORDS.back)).not.toHaveLength(0);
  });

  it.each(["offline", "error"] as const)(
    "offers to read the chapter again when that failed (%s)",
    async (status) => {
      state.modules = status;
      state.page = "loading";
      await draw(null);
      expect(text()).toContain(RUSH_BOARD_WORDS.cantOpen("Recruitment"));
      await press(/^Try again/);
      expect(state.readModules).toHaveBeenCalled();
    },
  );

  it("listens for the count on the app's own channels", async () => {
    await draw(inTheRoom());
    expect(state.asked.attach).toBe(attachBidVote);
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
