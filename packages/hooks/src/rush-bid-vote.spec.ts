import { describe, expect, it } from "vitest";
import {
  bidVoteBanner,
  bidVoteCounts,
  bidVoteLeft,
  bidVoteLink,
  bidVoteNamesTabs,
  bidVoteOpenMoment,
  nextBidVoteName,
  pickBidVoteName,
  rushBidVoteView,
  type RushBidVote,
  type RushBidVoteName,
  type RushBidVoteViewOptions,
} from "./rush-bid-vote";
import {
  RUSH_BID_VOTE_NAME_AT as AT,
  rushBidVoteFixture,
  rushBidVoteNameFixture,
} from "./rush-fixtures";

/** An evening, and the day vote's closing time the next one. */
const now = new Date(2026, 10, 4, 21, 0);
const closesAt = new Date(2026, 10, 5, 20, 0).toISOString();
const NAMES = [
  "Owen Bradley",
  "Oscar Lindgren",
  "Kai Nakamura",
  "Finn Gallagher",
];

/** One name for each patch, in order. */
const namesOf = (...patches: Partial<RushBidVoteName>[]): RushBidVoteName[] =>
  patches.map((patch, at) =>
    rushBidVoteNameFixture({
      id: `n${at + 1}`,
      candidate_id: `p${at + 1}`,
      display_name: NAMES[at],
      ...patch,
    }),
  );

const room = (
  names: RushBidVoteName[],
  over: Partial<RushBidVote> = {},
): RushBidVote => rushBidVoteFixture({ names, ...over });
const day = (
  names: RushBidVoteName[],
  over: Partial<RushBidVote> = {},
): RushBidVote => room(names, { mode: "until", closes_at: closesAt, ...over });

const see = (
  vote: RushBidVote,
  options: Partial<RushBidVoteViewOptions> = {},
) => rushBidVoteView(vote, { now, viewerId: "me", ...options });

const RUNS = { viewer_runs: true };
const NO_BALLOT = { viewer_can_answer: false };
const labels = (actions: { label: string }[]) =>
  actions.map((action) => action.label);
const closedAt = (minute: number) =>
  new Date(2026, 10, 4, 20, minute).toISOString();

describe("a vote in the room, while a name is open", () => {
  const names = namesOf(
    { ...AT.closed, closed_at: closedAt(10), voted: 44 },
    { voted: 31 },
    AT.waiting,
  );

  it("gives a voter the open name with their answers, and nothing to run", () => {
    const view = see(room(names));
    expect(view).toMatchObject({
      layout: "stage",
      steps: { at: 2, of: 3 },
      title: "Bid vote, 2 of 3",
      titleLine: "Bid vote · 2 of 3",
      onWall: false,
      rules: "Your vote is anonymous.",
      headerAction: null,
      actions: [],
      stage: {
        name: "Oscar Lindgren",
        phase: "voting",
        outcome: null,
        split: null,
        turnout: {
          line: "31 of 47 have voted",
          needed: "24 needed",
          fill: 31 / 47,
          mark: 24 / 47,
          short: false,
        },
      },
    });
    expect(view.stage?.pills).toEqual([
      { answer: "no", label: "No", picked: false },
      { answer: "abstain", label: "Abstain", picked: false },
      { answer: "yes", label: "Yes", picked: false },
    ]);
    // In the room everybody is listed, whoever is on the stage among them.
    expect(view.groups).toEqual([{ title: "In this vote", names: view.names }]);
  });

  it("marks the list beside the stage: settled, open, still to come", () => {
    expect(see(room(names)).names.map((name) => name.standing)).toEqual([
      { mark: "passed", word: "Passed", spoken: "Owen Bradley, Passed" },
      { mark: null, word: "Voting", spoken: "Oscar Lindgren, Voting" },
      { mark: null, word: null, spoken: "Kai Nakamura, Not open yet" },
    ]);
  });

  it.each([
    ["skipped", "Skipped"],
    ["ended", "No result"],
  ] as const)("says what a name that was %s came to", (status, word) => {
    const passedOver = { status, viewer_can_answer: false };
    expect(see(room(namesOf(passedOver, {}))).names[0]?.standing).toEqual({
      mark: null,
      word,
      spoken: `Owen Bradley, ${word}`,
    });
  });

  it("gives a runner off the voter list the controls and no answers", () => {
    const view = see(
      room(
        names.map((name) => ({ ...name, ...NO_BALLOT })),
        RUNS,
      ),
    );
    expect(view.stage?.pills).toBeNull();
    expect(view.headerAction).toMatchObject({
      key: "end",
      label: "End the vote",
      step: { do: "end", voteId: "v1" },
      disabled: false,
      confirm: { title: "End the vote?", action: "End the vote" },
    });
    expect(view.actions).toMatchObject([
      {
        key: "close",
        label: "Close voting",
        step: { do: "close", nameId: "n2" },
        disabled: false,
        why: null,
        confirm: null,
      },
      {
        key: "skip",
        label: "Skip",
        step: { do: "skip", nameId: "n2" },
        confirm: {
          title: "Skip Oscar Lindgren?",
          body: "31 votes are removed. This can't be undone.",
          action: "Skip",
        },
      },
    ]);
  });

  it("asks before a skip only when votes are in", () => {
    const skip = (voted: number) =>
      see(room(namesOf({ voted }, AT.waiting), RUNS)).actions[1];
    expect(skip(1)).toMatchObject({
      key: "skip",
      confirm: { body: "1 vote is removed. This can't be undone." },
    });
    expect(skip(0)).toMatchObject({ key: "skip", confirm: null });
  });

  it("gives a runner who votes both, but no answers on a big screen", () => {
    const vote = room(names, RUNS);
    expect(see(vote).stage?.pills).toHaveLength(3);
    expect(see(vote, { bigScreen: true }).stage?.pills).toBeNull();
    expect(see(vote, { bigScreen: true })).toMatchObject({
      onWall: true,
      rules: "Votes are anonymous.",
    });
    expect(see(vote, { bigScreen: true }).actions).toHaveLength(2);
    // Anybody else's screen is their own, and so is a day vote's page.
    expect(see(room(names), { bigScreen: true }).stage?.pills).toHaveLength(3);
    expect(see(day(namesOf({}, {}), RUNS), { bigScreen: true })).toMatchObject({
      onWall: false,
      stage: { pills: { length: 3 } },
    });
  });

  it("keeps what only the runner reads off a big screen, once it has ended too", () => {
    const rated = { ...AT.closed, rating_average: 4.5, rating_count: 14 };
    const one = (over: Partial<RushBidVote>) =>
      see(room(namesOf(rated), { ...RUNS, ...over }), { bigScreen: true });
    for (const view of [one({}), one({ status: "ended" })]) {
      expect(view).toMatchObject({ onWall: true, stage: { rating: null } });
    }
  });

  it("reads ahead whoever the room goes to next", () => {
    expect(see(room(names)).upNext?.nameId).toBe("n3");
    expect(see(room(namesOf(AT.closed, {}))).upNext).toBeNull();
  });

  it("draws someone who neither votes nor runs it nothing to press", () => {
    const view = see(room(names.map((name) => ({ ...name, ...NO_BALLOT }))));
    expect(view.stage).toMatchObject({ pills: null });
    expect(view.stage?.turnout?.line).toBe("31 of 47 have voted");
    expect([view.headerAction, ...view.actions]).toEqual([null]);
  });

  it("shows the answer the viewer gave, and drops Abstain when it's off", () => {
    const view = see(
      room(namesOf({ viewer_answer: "no", can_abstain: false }, AT.waiting)),
    );
    expect(view.stage?.pills).toEqual([
      { answer: "no", label: "No", picked: true },
      { answer: "yes", label: "Yes", picked: false },
    ]);
  });

  it("holds Close voting until quorum, and says how many that is", () => {
    const close = (patch: Partial<RushBidVoteName>, options = {}) =>
      see(room(namesOf(patch, AT.waiting), RUNS), options).actions[0];
    expect(close({ voted: 23 })).toMatchObject({
      disabled: true,
      why: "Quorum is 24 members",
    });
    expect(close({ voted: 24 })).toMatchObject({ disabled: false, why: null });
    expect(close({ voted: 0, eligible: 1, quorum_needed: 1 })).toMatchObject({
      why: "Quorum is 1 member",
    });
  });

  it("holds every control offline, with a reason, and while one is out, without", () => {
    const vote = room(names, RUNS);
    const all = (options: Partial<RushBidVoteViewOptions>) => {
      const { headerAction, actions } = see(vote, options);
      return [headerAction, ...actions];
    };
    for (const action of all({ offline: true })) {
      expect(action).toMatchObject({ disabled: true, why: "You're offline" });
    }
    for (const action of all({ busy: true })) {
      expect(action).toMatchObject({ disabled: true, why: null });
    }
  });

  it("says who is looking when the names may be seen", () => {
    const rules = (
      names_seen_by: RushBidVoteName["names_seen_by"],
      votes = {},
    ) => see(room(namesOf({ names_seen_by, ...votes }))).rules;
    expect(rules("runner")).toMatch(/^Whoever runs it will see your vote\./);
    expect(rules("everyone")).toMatch(/^Everyone will see your vote\./);
    expect(rules("everyone", NO_BALLOT)).toMatch(
      /^Everyone will see each vote\./,
    );
  });
});

describe("a vote in the room, between names", () => {
  const settled = namesOf(
    {
      ...AT.closed,
      closed_at: closedAt(10),
      voted: 44,
      yes_count: 39,
      no_count: 4,
      abstain_count: 1,
    },
    AT.waiting,
    { status: "skipped", viewer_can_answer: false },
  );

  it("keeps the last result up, with the next name to open", () => {
    const view = see(room(settled, RUNS));
    expect(view.stage).toMatchObject({
      name: "Owen Bradley",
      outcome: { word: "Passed", went: "passed" },
      turnout: null,
      pills: null,
      split: {
        yes: 39,
        no: 4,
        abstain: 1,
        line: "39\u00a0yes, 4\u00a0no, 1\u00a0abstained",
        toPass: "67% to pass",
      },
      hushed: true,
    });
    expect(view.rules).toBe("Only whoever runs votes sees the count.");
    expect(view.actions).toMatchObject([
      {
        key: "next",
        label: "Next person",
        step: { do: "open", nameId: "n2" },
        disabled: false,
      },
      {
        key: "again",
        label: "Vote again",
        step: { do: "open", nameId: "n1" },
        confirm: {
          title: "Vote again on Owen Bradley?",
          body: "This removes the result. It can't be undone.",
          action: "Vote again",
        },
      },
    ]);
  });

  it("ends with End the vote once nobody is waiting", () => {
    const view = see(
      room(
        namesOf(
          { ...AT.closed, closed_at: closedAt(10) },
          {
            ...AT.closed,
            result: "not_passed",
            closed_at: closedAt(20),
          },
        ),
        RUNS,
      ),
    );
    expect(view.stage).toMatchObject({
      name: "Oscar Lindgren",
      outcome: { word: "Not passed", went: "failed" },
      standing: { mark: "notPassed", word: "Not passed" },
    });
    expect(view.headerAction).toBeNull();
    expect(labels(view.actions)).toEqual(["End the vote", "Vote again"]);
    // Every name has its result, so there is nothing to ask about.
    expect(view.actions[0]?.confirm).toBeNull();
  });

  it("asks before ending over a skipped name, which gets no result", () => {
    const view = see(
      room(
        namesOf(
          { ...AT.closed, closed_at: closedAt(10) },
          { status: "skipped", viewer_can_answer: false },
        ),
        RUNS,
      ),
    );
    expect(view.actions[0]).toMatchObject({
      key: "end",
      confirm: {
        body: "Oscar Lindgren ends without a result. This can't be undone.",
      },
    });
  });

  it("shows a voter the result and no count they weren't sent", () => {
    const view = see(
      room(namesOf({ ...AT.closed, closed_at: closedAt(10) }, AT.waiting)),
    );
    expect(view.stage).toMatchObject({
      outcome: { word: "Passed" },
      split: null,
      opensNames: false,
    });
    expect(view.rules).toBeNull();
    expect(view.actions).toEqual([]);
  });

  it("opens who voted for whoever may see it, in the open when everyone may", () => {
    const seen = (names_seen_by: "runner" | "everyone") =>
      see(
        room(
          namesOf({
            ...AT.closed,
            closed_at: closedAt(10),
            names_seen_by,
            viewer_sees_names: true,
            yes_count: 39,
            no_count: 4,
            abstain_count: 0,
          }),
        ),
      ).stage;
    expect(seen("runner")).toMatchObject({
      opensNames: true,
      hushed: true,
      split: { line: "39\u00a0yes, 4\u00a0no" },
    });
    expect(seen("everyone")).toMatchObject({ opensNames: true, hushed: false });
  });

  it("starts at the first name, before any is open", () => {
    const view = see(room(namesOf(AT.waiting, AT.waiting), RUNS));
    expect(view.stage).toMatchObject({
      name: "Owen Bradley",
      outcome: { word: "Not open yet", went: null },
      turnout: null,
    });
    expect(view.rules).toBeNull();
    expect(labels(view.actions)).toEqual(["Open voting"]);
    expect(view.headerAction?.confirm?.body).toBe(
      "2 names end without a result. This can't be undone.",
    );
  });
});

describe("a name that ends without a result while it is open", () => {
  const GONE = { status: "ended", viewer_can_answer: false } as const;
  const SKIPPED = { status: "skipped", viewer_can_answer: false } as const;
  const CLOSED = { ...AT.closed, closed_at: closedAt(10) };
  const opened = (...patches: Partial<RushBidVoteName>[]) =>
    bidVoteOpenMoment(room(namesOf(...patches)));

  it("stays up with No result, and the runner goes on from it", () => {
    const seen = opened(CLOSED, {}, AT.waiting);
    const vote = room(namesOf(CLOSED, GONE, AT.waiting), RUNS);
    const view = see(vote, { opened: seen });
    expect(view.stage).toMatchObject({
      name: "Oscar Lindgren",
      outcome: { word: "No result" },
      turnout: null,
      pills: null,
    });
    expect(view.steps).toEqual({ at: 2, of: 3 });
    expect(labels(view.actions)).toEqual(["Next person"]);
    expect(labels([view.headerAction!])).toEqual(["End the vote"]);
    // Someone who opens the page after it ended sees the last result.
    expect(see(vote).stage?.name).toBe("Owen Bradley");
  });

  it("does so for the first name of the vote too", () => {
    const view = see(room(namesOf(GONE, AT.waiting), RUNS), {
      opened: opened({}, AT.waiting),
    });
    expect(view.stage).toMatchObject({
      name: "Owen Bradley",
      outcome: { word: "No result" },
    });
  });

  it("gives way to the next name to open, and to a newer result", () => {
    const seen = opened(CLOSED, {}, AT.waiting);
    const shown = (...patches: Partial<RushBidVoteName>[]) =>
      see(room(namesOf(...patches)), { opened: seen }).stage?.name;
    expect(shown(CLOSED, GONE, {})).toBe("Kai Nakamura");
    // The page missed the third name opening: its result is the newer thing.
    expect(shown(CLOSED, GONE, { ...AT.closed, closed_at: closedAt(30) })).toBe(
      "Kai Nakamura",
    );
  });

  it("leaves End the vote once nobody is waiting", () => {
    const view = see(room(namesOf(CLOSED, GONE), RUNS), {
      opened: opened(CLOSED, {}),
    });
    expect(view.headerAction).toBeNull();
    expect(labels(view.actions)).toEqual(["End the vote"]);
    expect(view.actions[0]?.confirm).toBeNull();
  });

  it("keeps the last name up when it is skipped, to open or to end the vote", () => {
    const view = see(room(namesOf(CLOSED, SKIPPED), RUNS), {
      opened: opened(CLOSED, {}),
    });
    expect(view.stage).toMatchObject({
      name: "Oscar Lindgren",
      outcome: { word: "Skipped" },
    });
    expect(view.headerAction).toBeNull();
    expect(labels(view.actions)).toEqual(["Open voting", "End the vote"]);
  });

  it("has a moment only while a name is open", () => {
    expect(opened(CLOSED, AT.waiting)).toBeNull();
    expect(opened(CLOSED, {})).toBe("n2:1/n1:1");
  });
});

describe("looking at another name", () => {
  const names = namesOf(
    { ...AT.closed, closed_at: closedAt(10) },
    { voted: 30 },
    AT.waiting,
    { status: "skipped", viewer_can_answer: false },
  );
  const vote = room(names, RUNS);

  it("shows the one picked, and holds opening it while another is open", () => {
    const look = (nameId: string) =>
      see(vote, { pick: pickBidVoteName(vote, nameId) });
    expect(look("n3").stage?.name).toBe("Kai Nakamura");
    expect(look("n3").stage?.outcome?.word).toBe("Not open yet");
    expect(look("n3").steps).toEqual({ at: 3, of: 4 });
    expect(look("n3").actions).toMatchObject([
      {
        key: "open",
        label: "Open voting",
        disabled: true,
        why: "Another name is open",
      },
    ]);
    expect(labels(look("n1").actions)).toEqual(["Vote again"]);
    expect(look("n1").actions[0]?.disabled).toBe(true);
    expect(labels(look("n4").actions)).toEqual(["Open voting"]);
    expect(labels(look("n2").actions)).toEqual(["Close voting", "Skip"]);
  });

  it("goes back to the vote when it moves on", () => {
    const pick = pickBidVoteName(vote, "n3");
    const moved = room(
      names.map((name) =>
        name.id === "n2"
          ? { ...name, ...AT.closed, closed_at: closedAt(30) }
          : name,
      ),
      RUNS,
    );
    expect(see(moved, { pick }).stage?.name).toBe("Oscar Lindgren");
    // A ballot counted isn't the vote moving on.
    const counted = room(
      names.map((name) => ({ ...name, voted: name.voted + 1 })),
      RUNS,
    );
    expect(see(counted, { pick }).stage?.name).toBe("Kai Nakamura");
  });
});

describe("nextBidVoteName", () => {
  const next = (statuses: RushBidVoteName["status"][], afterId: string) =>
    nextBidVoteName(namesOf(...statuses.map((status) => ({ status }))), afterId)
      ?.id;

  it("takes the first waiting after it, else the first waiting at all", () => {
    expect(next(["closed", "waiting", "waiting"], "n1")).toBe("n2");
    expect(next(["waiting", "skipped", "closed", "waiting"], "n3")).toBe("n4");
    expect(next(["waiting", "waiting", "closed"], "n3")).toBe("n1");
    // A skipped name isn't offered: it was passed over.
    expect(next(["skipped", "closed"], "n2")).toBeUndefined();
  });
});

describe("a vote over a day", () => {
  const names = namesOf(
    { voted: 31, viewer_answer: "yes" },
    { voted: 12 },
    { voted: 0, ...NO_BALLOT },
  );

  it("takes a voter through whoever waits on them, one at a time", () => {
    const view = see(day(names));
    expect(view).toMatchObject({
      layout: "stage",
      stage: { name: "Oscar Lindgren", turnout: null, line: null },
      steps: { at: 2, of: 3 },
      title: "Bid vote, 2 of 3",
      titleLine: "Bid vote · 1 left",
      rules:
        "12 of 47 have voted. Closes tomorrow at\u00a08:00\u00a0PM. Your vote is anonymous.",
      upNext: null,
      headerAction: null,
      actions: [],
    });
    expect(view.stage?.pills).toHaveLength(3);
    // Nobody else waits, and the third has no answer to give.
    expect(
      view.groups.map(({ title, names: people }) => [
        title,
        ...people.map((name) => name.standing.word),
      ]),
    ).toEqual([
      ["Answered", "Yes"],
      ["The rest", null],
    ]);
  });

  it("keeps whoever is settled in the list beside the one shown", () => {
    // Kept open another day: only who fell short is open again.
    const view = see(day(namesOf({}, AT.closed, {})));
    expect(
      view.groups.map(({ title, names: people }) => [
        title,
        ...people.map((name) => name.name),
      ]),
    ).toEqual([
      ["Still to answer", "Kai Nakamura"],
      ["The rest", "Oscar Lindgren"],
    ]);
  });

  it("lists who is still to answer beside the one shown, and reads ahead", () => {
    const rated = { rating_average: 4.2, rating_count: 6 };
    const view = see(day(namesOf({}, rated, {})));
    expect(view.stage?.name).toBe("Owen Bradley");
    expect(view.upNext?.name).toBe("Oscar Lindgren");
    expect(view.titleLine).toBe("Bid vote · 3 left");
    expect(view.groups.map((group) => group.title)).toEqual([
      "Still to answer",
    ]);
    expect(view.groups[0]?.names.map((name) => name.line)).toEqual([
      "4.2 from 6 ratings",
      null,
    ]);
  });

  it("keeps up somebody looked at again, with their answer to change", () => {
    const vote = day(names);
    const view = see(vote, { pick: pickBidVoteName(vote, "n1") });
    expect(view.stage).toMatchObject({ name: "Owen Bradley", answer: "Yes" });
    expect(view.titleLine).toBe("Bid vote · 1 left");
  });

  it("lists everybody once each is answered, until when it can change", () => {
    const vote = day(
      namesOf({ viewer_answer: "yes" }, { viewer_answer: "abstain" }),
    );
    const view = see(vote);
    expect(view).toMatchObject({
      layout: "list",
      stage: null,
      steps: null,
      groups: [],
      titleLine: "Bid vote",
      heading: {
        title: "That's everyone",
        line: "You can change an answer until tomorrow at 8:00 PM.",
      },
    });
    expect(view.names.map((name) => name.answer)).toEqual(["Yes", "Abstain"]);
    // Answering the last one shows it for a moment, still on the stage.
    expect(see(vote, { pick: pickBidVoteName(vote, "n2") }).stage?.name).toBe(
      "Oscar Lindgren",
    );
  });

  it("lists everybody for whoever has no answer to give, with how far each is", () => {
    const view = see(
      day(
        names.map((name) => ({ ...name, ...NO_BALLOT })),
        RUNS,
      ),
    );
    expect(view.names.map((name) => name.line)).toEqual([
      "31 of 47 voted",
      "12 of 47 voted",
      "0 of 47 voted",
    ]);
    expect(view.heading).toEqual({
      title: "Bid vote",
      line: "Closes tomorrow at\u00a08:00\u00a0PM. Votes are anonymous.",
    });
  });

  it("lets a runner close it, asked once", () => {
    const view = see(day(names, RUNS));
    expect(view.headerAction).toMatchObject({
      label: "Close voting",
      step: { do: "closeDay", voteId: "v1" },
      confirm: {
        title: "Close voting?",
        body: "Voting closes on 3 names now. 2 of them are short of quorum. This can't be undone.",
        action: "Close voting",
      },
    });
    expect(view.actions).toEqual([]);
  });

  it("says how many names would close short of quorum", () => {
    const body = (...voted: number[]) =>
      see(day(namesOf(...voted.map((count) => ({ voted: count }))), RUNS))
        .headerAction?.confirm?.body;
    expect(body(31, 24)).toBe(
      "Voting closes on 2 names now. This can't be undone.",
    );
    expect(body(31, 23)).toBe(
      "Voting closes on 2 names now. 1 of them is short of quorum. This can't be undone.",
    );
    expect(body(0, 23)).toBe(
      "Voting closes on 2 names now. All of them are short of quorum. This can't be undone.",
    );
    expect(body(31)).toBe(
      "Voting closes on Owen Bradley now. This can't be undone.",
    );
  });

  it("stops at its closing time on this clock, before the result is read", () => {
    const late = see(day(names, RUNS), { now: new Date(2026, 10, 5, 20, 0) });
    expect(late.names[0]).toMatchObject({
      phase: "counting",
      pills: null,
      line: "Voting closed",
      turnout: null,
      split: null,
    });
    expect(late.layout).toBe("list");
    expect(late.titleLine).toBe("Bid vote");
    expect(late.heading.line).toBeNull();
    expect(late.headerAction).toBeNull();
    expect(late.actions).toEqual([]);
  });

  it("puts one name alone on the stage", () => {
    const view = see(day(namesOf({ voted: 5 }), RUNS));
    expect(view).toMatchObject({
      layout: "stage",
      steps: null,
      groups: [],
      title: "Bid vote",
      titleLine: "Bid vote",
    });
    expect(view.stage?.pills).toHaveLength(3);
    expect(view.headerAction?.confirm?.body).toBe(
      "Voting closes on Owen Bradley now. It's short of quorum. This can't be undone.",
    );
  });

  it("says who fell short, and lets the runner keep it open or end it", () => {
    const short = namesOf(
      { ...AT.closed, closed_at: closesAt, voted: 40 },
      { ...AT.short, voted: 19 },
    );
    const runner = see(day(short, RUNS));
    expect(runner.names[0]).toMatchObject({ line: "Passed", turnout: null });
    expect(runner.names[1]).toMatchObject({
      phase: "short",
      outcome: { word: "Too few voted", went: "short" },
      line: "Too few voted, 19 of the 24 needed",
      pills: null,
      turnout: { short: true, needed: "24 needed", line: "19 of 47 voted" },
    });
    expect(runner.headerAction).toBeNull();
    expect(runner.actions).toMatchObject([
      { label: "Keep open another day", step: { do: "extend", voteId: "v1" } },
      {
        label: "End without a result",
        step: { do: "end", voteId: "v1" },
        confirm: {
          body: "Oscar Lindgren ends without a result. This can't be undone.",
          action: "End without a result",
        },
      },
    ]);
    const voter = see(day(short));
    expect(voter.names[1]).toMatchObject({
      line: "Too few voted, 19 of the 24 needed",
      turnout: { line: "19 of 47 voted" },
    });
    expect(voter.actions).toEqual([]);
  });
});

describe("a vote that has ended", () => {
  const names = namesOf(
    { ...AT.closed, closed_at: closedAt(10) },
    { ...AT.closed, result: "not_passed", closed_at: closedAt(20) },
    { status: "ended", viewer_can_answer: false, voted: 0 },
    { status: "skipped", viewer_can_answer: false },
  );

  it("is the list with its results, with nothing left to do", () => {
    const view = see(room(names, { status: "ended", ...RUNS }));
    expect(view).toMatchObject({
      running: false,
      layout: "list",
      stage: null,
      steps: null,
      titleLine: "Bid vote",
      headerAction: null,
      actions: [],
    });
    expect(view.names.map((name) => name.line)).toEqual([
      "Passed",
      "Not passed",
      "No result",
      "Skipped",
    ]);
  });

  it("draws one name on the stage", () => {
    const view = see(room(names.slice(0, 1), { status: "ended" }));
    expect(view.layout).toBe("stage");
    expect(view.stage?.outcome?.word).toBe("Passed");
  });

  it("says a result entered from a vote held elsewhere, with no rules or count", () => {
    const entered = namesOf({
      ...AT.closed,
      eligible: null,
      quorum_needed: null,
      pass_percent: null,
      can_abstain: null,
      names_seen_by: null,
    });
    const view = see(
      room(entered, { mode: "outside", status: "ended", ...RUNS }),
    );
    expect(view.rules).toBeNull();
    expect(view.stage).toMatchObject({
      outcome: { word: "Passed" },
      split: null,
      turnout: null,
    });
  });
});

describe("what a name says of the prospect", () => {
  const about = (patch: Partial<RushBidVoteName>) =>
    see(room(namesOf(patch))).stage;

  it("gives their class and whose prospect they are", () => {
    expect(
      about({ class_year: 2029, owner_id: "u2", owner_name: "Brandon Yee" })
        ?.by,
    ).toBe("Brandon's prospect · Class of 2029");
    expect(about({ owner_id: "me", owner_name: "Brandon Yee" })?.by).toBe(
      "Your prospect",
    );
    expect(about({})?.by).toBeNull();
  });

  it("gives the rating to whoever was sent it", () => {
    expect(about({ rating_average: 4.5, rating_count: 14 })?.rating).toEqual({
      average: "4.5",
      from: "from 14 ratings",
    });
    expect(about({ rating_average: 4.96, rating_count: 1 })?.rating).toEqual({
      average: "5",
      from: "from 1 rating",
    });
    expect(about({ rating_average: null, rating_count: 0 })?.rating).toBeNull();
    expect(about({})?.rating).toBeNull();
  });
});

describe("a name's number", () => {
  it("counts the names the viewer was given, in the vote's order", () => {
    // The API leaves a viewer's own name out, and nothing here shows a gap.
    const view = see(room(namesOf(AT.closed, {})));
    expect(view.steps).toEqual({ at: 2, of: 2 });
    expect(view.names.map((name) => name.number)).toEqual([1, 2]);
  });
});

describe("a name that isn't settled gives up no count", () => {
  /** As if the API had sent what it never should. */
  const LEAK = {
    yes_count: 733,
    no_count: 755,
    abstain_count: 777,
    viewer_sees_names: true,
  };
  const STATUSES = ["open", "waiting", "too_few", "skipped", "ended"] as const;
  const viewers = [
    ["a voter", {}, {}],
    ["a runner", RUNS, NO_BALLOT],
    ["a runner who votes", RUNS, {}],
    ["neither", {}, NO_BALLOT],
  ] as const;

  it.each(viewers)("to %s", (_, vote, name) => {
    for (const status of STATUSES) {
      for (const make of [room, day]) {
        for (const names of [
          namesOf({ status, ...name, ...LEAK }),
          namesOf({ status, ...name, ...LEAK }, { status, ...name, ...LEAK }),
        ]) {
          for (const at of [now, new Date(2026, 10, 6)]) {
            const view = see(make(names, vote), { now: at });
            expect(JSON.stringify(view)).not.toMatch(/733|755|777/);
            for (const each of view.names) {
              expect(each.split).toBeNull();
              expect(each.opensNames).toBe(false);
            }
          }
        }
      }
    }
  });

  it("nor through the count itself", () => {
    expect(
      bidVoteCounts({ result: null, yes_count: 1, no_count: 2 }),
    ).toBeNull();
    expect(
      bidVoteCounts({ result: "passed", yes_count: 1, no_count: 2 }),
    ).toEqual({ yes: 1, no: 2, abstain: 0 });
  });
});

describe("bidVoteNamesTabs", () => {
  const person = (id: string) => ({ user_id: id, display_name: id });

  it("counts the people under each answer, and leaves out an empty Abstained", () => {
    expect(
      bidVoteNamesTabs({
        yes: [person("a"), person("b")],
        no: [],
        abstain: [],
      }).map((tab) => tab.label),
    ).toEqual(["Yes 2", "No 0"]);
    expect(
      bidVoteNamesTabs({ yes: [], no: [], abstain: [person("a")] })[2],
    ).toEqual({
      answer: "abstain",
      label: "Abstained 1",
      people: [person("a")],
    });
  });
});

describe("the way in", () => {
  it("says what the row at the top of Recruitment says", () => {
    const detail = (vote: RushBidVote, at = now) =>
      bidVoteBanner(vote, at).detail;
    expect(bidVoteBanner(room(namesOf({})), now)).toEqual({
      voteId: "v1",
      title: "Bid vote",
      detail: "Voting now",
      take: "Vote",
    });
    expect(detail(day(namesOf({}, {}, {})))).toBe(
      "3 left. Closes tomorrow at 8:00 PM",
    );
    expect(detail(day(namesOf({ viewer_answer: "yes" })))).toBe(
      "Closes tomorrow at 8:00 PM",
    );
    expect(
      bidVoteBanner(day(namesOf({ viewer_answer: "yes" })), now).take,
    ).toBe("Open");
    expect(detail(day(namesOf({})), new Date(2026, 10, 5, 20, 1))).toBe(
      "Voting closed",
    );
    expect(detail(day(namesOf(AT.short)))).toBe("Voting closed");
  });

  it("counts what waits on the viewer", () => {
    const names = namesOf({}, { viewer_answer: "no" }, NO_BALLOT, AT.closed);
    expect(bidVoteLeft(day(names), now)).toBe(1);
    expect(bidVoteLeft(day(names, { status: "ended" }), now)).toBe(0);
  });

  it("starts a vote from the board, while none runs", () => {
    const link = (over: Partial<Parameters<typeof bidVoteLink>[0]> = {}) =>
      bidVoteLink({
        runs: true,
        running: null,
        fetched: true,
        ready: 3,
        offline: false,
        ...over,
      });
    expect(link()).toEqual({
      label: "Start a vote",
      disabled: false,
      why: null,
    });
    expect(link({ ready: 0 })).toMatchObject({
      disabled: true,
      why: "Nobody is Bid ready",
    });
    expect(link({ offline: true })).toMatchObject({
      disabled: true,
      why: "You're offline",
    });
    expect(link({ running: undefined, fetched: false })).toMatchObject({
      disabled: true,
      why: null,
    });
    // A read that failed holds nothing.
    expect(link({ running: undefined })).toMatchObject({
      disabled: false,
    });
    expect(link({ runs: false })).toBeNull();
    // The one running is the task on top of the page.
    expect(link({ running: room(namesOf({})) })).toBeNull();
  });
});
