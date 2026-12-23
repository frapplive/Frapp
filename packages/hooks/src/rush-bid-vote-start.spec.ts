import { describe, expect, it } from "vitest";
import { hoverWordProblem } from "@repo/validation";
import {
  bidReadyCandidates,
  bidVoteResults,
  bidVoteStart,
  bidVoteStartDraft,
  withBidVoteResult,
  type BidVoteStartDraft,
} from "./rush-bid-vote-start";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_START_WORDS,
  RUSH_BID_VOTE_WORDS,
  bidVoteClosesWords,
  bidVoteUntilWords,
} from "./rush-bid-vote-words";
import { rushCandidateFixture, rushStageFixture } from "./rush-fixtures";

const now = new Date(2026, 10, 4, 21, 15);

describe("bidReadyCandidates", () => {
  const stages = [
    rushStageFixture("second", "Second look", "bid_ready", 5),
    rushStageFixture("ready", "Bid ready", "bid_ready", 4),
    rushStageFixture("old", "Old", "bid_ready", 6, { hidden: true }),
    rushStageFixture("new", "New", "new", 0),
  ];
  const at = (
    id: string,
    stage: string,
    day: number,
    over: Parameters<typeof rushCandidateFixture>[0] = {},
  ) =>
    rushCandidateFixture({
      id,
      stage,
      created_at: `2026-10-0${day}T12:00:00Z`,
      ...over,
    });
  const ids = (candidates: ReturnType<typeof at>[]) =>
    bidReadyCandidates(candidates, stages).map((candidate) => candidate.id);

  it("goes stage by stage, newest first in each, as the board reads", () => {
    expect(
      ids([
        at("a", "second", 9),
        at("b", "ready", 1),
        at("c", "ready", 3),
        at("d", "new", 4),
        at("e", "old", 5),
      ]),
    ).toEqual(["c", "b", "a"]);
  });

  it("orders two added at the same moment by id, last first", () => {
    expect(ids([at("a", "ready", 1), at("b", "ready", 1)])).toEqual(["b", "a"]);
  });

  it("leaves out who is closed, withdrew, or already has a bid", () => {
    expect(
      ids([
        at("closed", "ready", 1, { closed_reason: "not_interested" }),
        at("withdrew", "ready", 1, { withdrew: true }),
        at("given", "ready", 1, { bid_state: "extended" }),
        at("joined", "ready", 1, { bid_state: "accepted" }),
        // Said no before, and is back in Bid ready.
        at("again", "ready", 1, { bid_state: "declined" }),
      ]),
    ).toEqual(["again"]);
  });

  it("leaves out who is linked to a Frapp account, whatever their mark says", () => {
    expect(
      ids([at("linked", "ready", 2, { user_id: "u9" }), at("a", "ready", 1)]),
    ).toEqual(["a"]);
  });
});

describe("starting a vote", () => {
  const draft = bidVoteStartDraft(now);
  const start = (
    over: Partial<BidVoteStartDraft> = {},
    options: Partial<Parameters<typeof bidVoteStart>[1]> = {},
  ) => bidVoteStart({ ...draft, ...over }, { now, ready: 3, ...options });

  it("opens on tomorrow at 8:00 PM", () => {
    expect(draft).toEqual({
      mode: "until",
      date: "2026-11-05",
      time: "20:00",
    });
    expect(start()).toEqual({
      untilLabel: "Tomorrow at 8:00 PM",
      days: { first: "2026-11-04", last: "2026-11-18" },
      timeProblem: null,
      disabled: false,
      why: null,
      send: {
        mode: "until",
        closes_at: new Date(2026, 10, 5, 20, 0).toISOString(),
      },
    });
  });

  it("names a later closing day as the vote's chip does", () => {
    expect(start({ date: "2026-11-06" }).untilLabel).toBe("Friday at 8:00 PM");
    expect(start({ date: "2026-11-18" }).untilLabel).toBe(
      "November 18 at 8:00 PM",
    );
  });

  it("starts in the room whatever the closing time says", () => {
    expect(start({ mode: "room", date: "", time: "" })).toMatchObject({
      untilLabel: null,
      timeProblem: null,
      disabled: false,
      send: { mode: "room" },
    });
  });

  it("holds Start on a closing time gone by, too soon, too far or half typed", () => {
    const today = { date: "2026-11-04" };
    expect(start({ ...today, time: "21:19" })).toMatchObject({
      timeProblem: "Pick a time at least 5 minutes away.",
      disabled: true,
      why: "Under 5 minutes away",
      send: null,
    });
    expect(start({ ...today, time: "21:20" }).disabled).toBe(false);
    expect(start({ ...today, time: "09:00" })).toMatchObject({
      timeProblem: "Pick a time in the future.",
      why: "Time already passed",
    });
    expect(start({ date: "2026-11-18", time: "21:15" }).disabled).toBe(false);
    expect(start({ date: "2026-11-18", time: "21:16" })).toMatchObject({
      timeProblem: "Pick a time within 14 days.",
      why: "Over 14 days away",
    });
    expect(start({ time: "" })).toMatchObject({
      untilLabel: null,
      timeProblem: "Pick a date and time.",
      why: "Date and time needed",
    });
  });

  it("holds Start with nobody ready, offline, or one already on its way", () => {
    expect(start({}, { ready: 0 })).toMatchObject({
      disabled: true,
      why: "Nobody is Bid ready",
    });
    expect(start({}, { offline: true, ready: 0 }).why).toBe("You're offline");
    expect(start({}, { busy: true })).toMatchObject({
      disabled: true,
      why: null,
      send: null,
    });
  });
});

describe("entering a result", () => {
  const ready = ["a", "b", "c"].map((id) => rushCandidateFixture({ id }));

  it("starts with nothing picked and Save held", () => {
    const results = bidVoteResults({}, ready);
    expect(results.rows.map((row) => row.passed)).toEqual([null, null, null]);
    expect(results).toMatchObject({
      disabled: true,
      why: "Pick a result",
      send: null,
    });
  });

  it("sends the ones picked, and takes a pick back", () => {
    let draft = withBidVoteResult({}, "a", true);
    draft = withBidVoteResult(draft, "b", false);
    draft = withBidVoteResult(draft, "c", true);
    draft = withBidVoteResult(draft, "c", true);
    expect(bidVoteResults(draft, ready)).toMatchObject({
      disabled: false,
      why: null,
      send: [
        { candidate_id: "a", passed: true },
        { candidate_id: "b", passed: false },
      ],
    });
    draft = withBidVoteResult(draft, "a", false);
    expect(bidVoteResults(draft, ready).rows[0]?.passed).toBe(false);
  });

  it("drops someone who is no longer Bid ready", () => {
    const draft = withBidVoteResult({}, "a", true);
    expect(bidVoteResults(draft, ready.slice(1))).toMatchObject({
      disabled: true,
      send: null,
    });
  });

  it("holds Save offline, while saving, and past what one save takes", () => {
    const draft = withBidVoteResult({}, "a", true);
    expect(bidVoteResults(draft, ready, { offline: true }).why).toBe(
      "You're offline",
    );
    expect(bidVoteResults(draft, ready, { busy: true })).toMatchObject({
      disabled: true,
      why: null,
      send: null,
    });
    const many = Array.from({ length: 101 }, (_, at) =>
      rushCandidateFixture({ id: `c${at}` }),
    );
    const all = Object.fromEntries(many.map(({ id }) => [id, true]));
    expect(bidVoteResults(all, many).why).toBe("Over 100 picked");
    expect(bidVoteResults(all, many.slice(1)).send).toHaveLength(100);
  });
});

describe("the words", () => {
  it("says a closing time by its day", () => {
    const at = (day: number, month = 10) => new Date(2026, month, day, 20, 0);
    expect(bidVoteUntilWords(at(4), new Date(2026, 10, 4, 9))).toBe(
      "Until 8:00 PM",
    );
    expect(bidVoteUntilWords(at(5), now)).toBe("Until 8:00 PM tomorrow");
    expect(bidVoteClosesWords(at(4), new Date(2026, 10, 4, 9))).toBe(
      "Closes today at 8:00 PM",
    );
    expect(bidVoteClosesWords(at(5), now)).toBe("Closes tomorrow at 8:00 PM");
    expect(bidVoteClosesWords(at(20), now)).toContain("20 at 8:00 PM");
  });

  it("names every answer control the same, and never by an answer", () => {
    for (const answer of Object.values(RUSH_BID_VOTE_WORDS.answers)) {
      expect(RUSH_BID_VOTE_ANSWER_TRACK).not.toMatch(
        new RegExp(`\\b${answer}\\b`, "i"),
      );
    }
  });

  it("says why a control is held in a hover word", () => {
    const { offline, nobodyReady, otherOpen, quorumIs } = RUSH_BID_VOTE_WORDS;
    const { pickResult, tooMany } = RUSH_BID_VOTE_START_WORDS;
    for (const word of [
      offline,
      nobodyReady,
      otherOpen,
      quorumIs(24),
      pickResult,
      tooMany(100),
    ]) {
      expect(hoverWordProblem(word), word).toBeNull();
    }
  });

  it("uses no em dashes", () => {
    expect(JSON.stringify(RUSH_BID_VOTE_WORDS)).not.toContain("\u2014");
  });
});
