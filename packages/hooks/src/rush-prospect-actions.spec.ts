import { describe, expect, it } from "vitest";
import { rushCandidateFixture, rushStageFixture } from "./rush-fixtures";
import { rushCardMoves } from "./rush-move";
import {
  rushCanMarkJoined,
  rushProspectActions,
  rushProspectIsMember,
} from "./rush-prospect-actions";

const STAGES = [
  rushStageFixture("new", "New", "new", 0),
  rushStageFixture("met", "Met", "met", 1),
  rushStageFixture("s_secret", "Secret", "met", 2, { hidden: true }),
  rushStageFixture("bid_ready", "Bid ready", "bid_ready", 3),
  rushStageFixture("closed", "Closed", "closed", 4),
  rushStageFixture("s_withdrew", "Withdrew", "closed", 5),
];
const ALL = { bid: true, move: true, invite: true };

type Over = Parameters<typeof rushCandidateFixture>[0];

function actions(
  over: Over,
  input: Partial<Parameters<typeof rushProspectActions>[0]> = {},
) {
  const { main, more } = rushProspectActions({
    candidate: rushCandidateFixture(over),
    stages: STAGES,
    access: ALL,
    viewerId: "me",
    isMember: false,
    writable: true,
    ...input,
  });
  return [main?.label ?? null, more.map((action) => action.label)];
}

const GIVEN = { bid_state: "extended", stage: "bid_ready" } as const;
const JOINED = { bid_state: "accepted", stage: "bid_ready" } as const;
const SAID_NO = {
  bid_state: "declined",
  stage: "closed",
  closed_reason: "not_interested",
} as const;

describe("rushProspectActions", () => {
  it("leads with the next stage, and offers the bid behind the dots", () => {
    expect(actions({ stage: "new" })).toEqual([
      "Move to Met",
      ["Mark bid given", "Close prospect", "Move to Bid ready"],
    ]);
  });

  it("leads with Mark bid given in a bid ready stage", () => {
    expect(actions({ stage: "bid_ready" })).toEqual([
      "Mark bid given",
      ["Close prospect", "Move to New", "Move to Met"],
    ]);
  });

  it("leads with Mark joined once a bid is given", () => {
    expect(actions(GIVEN)).toEqual([
      "Mark joined",
      ["Said no", "Bid not given", "Invite to Frapp", "Close prospect"],
    ]);
  });

  it("leads with the invite once they joined", () => {
    expect(actions(JOINED)).toEqual(["Invite to Frapp", ["Not joined"]]);
    expect(actions(JOINED, { isMember: true })).toEqual([null, ["Not joined"]]);
    // Still reading the roster.
    expect(actions(JOINED, { isMember: null })).toEqual([null, ["Not joined"]]);
  });

  it("offers another invite behind the dots while one is out", () => {
    const invite = {
      sent_at: "2026-12-20T12:00:00Z",
      sent_by_name: "Cole Hartman",
      pending: true,
    };
    expect(actions({ ...JOINED, invite })).toEqual([
      null,
      ["Invite again", "Not joined"],
    ]);
    expect(actions({ ...GIVEN, invite })[1]).toContain("Invite again");
    // Used or out of date: a new one leads again.
    expect(
      actions({ ...JOINED, invite: { ...invite, pending: false } })[0],
    ).toBe("Invite to Frapp");
  });

  it("reopens a closed prospect, and marks a bid given to one who said no", () => {
    const moves = [
      "Move to New",
      "Move to Met",
      "Move to Bid ready",
      "Move to Withdrew",
    ];
    expect(actions(SAID_NO)).toEqual(["Reopen", ["Mark bid given", ...moves]]);
    expect(actions({ stage: "closed", closed_reason: "no_response" })).toEqual([
      "Reopen",
      moves,
    ]);
  });

  it("offers someone closed with a bid given Reopen behind the dots, and no invite", () => {
    const [main, more] = actions({
      ...GIVEN,
      stage: "closed",
      closed_reason: "no_response",
    });
    expect(main).toBe("Mark joined");
    expect(more).toContain("Reopen");
    expect(more).not.toContain("Close prospect");
    expect(more).not.toContain("Invite to Frapp");
  });

  it("offers no invite to someone who withdrew, reopened since or not", () => {
    expect(actions({ ...GIVEN, withdrew: true })[1]).not.toContain(
      "Invite to Frapp",
    );
    expect(actions({ ...JOINED, withdrew: true })).toEqual([
      null,
      ["Not joined"],
    ]);
  });

  it("leaves out what the viewer's role can't do", () => {
    const access = { bid: false, move: true, invite: false };
    expect(actions({ stage: "met" }, { access })).toEqual([
      "Move to Bid ready",
      ["Close prospect", "Move to New"],
    ]);
    expect(actions({ stage: "bid_ready" }, { access })[0]).toBeNull();
    expect(actions(GIVEN, { access })).toEqual([null, ["Close prospect"]]);
    expect(actions(JOINED, { access })).toEqual([null, []]);
    // An invite marks them joined, so inviting alone isn't enough.
    expect(
      actions(JOINED, { access: { bid: false, move: true, invite: true } }),
    ).toEqual([null, []]);
    const bidOnly = { bid: true, move: false, invite: false };
    expect(actions({ stage: "met" }, { access: bidOnly })).toEqual([
      null,
      ["Mark bid given"],
    ]);
    expect(actions(SAID_NO, { access: bidOnly })).toEqual([
      null,
      ["Mark bid given"],
    ]);
  });

  it("offers nobody the marks on themselves", () => {
    const own = { ...GIVEN, user_id: "me" };
    expect(actions(own, { isMember: true })).toEqual([
      null,
      ["Close prospect"],
    ]);
  });

  it("keeps the main button and no rows under a paid-write hold", () => {
    expect(actions(GIVEN, { writable: false })).toEqual(["Mark joined", []]);
  });

  it("never records a stage's own name", () => {
    const { main, more } = rushProspectActions({
      candidate: rushCandidateFixture({ stage: "new" }),
      stages: STAGES,
      access: ALL,
      viewerId: "me",
      isMember: false,
      writable: true,
    });
    const moves = [main!, ...more].filter((action) => action.kind === "move");
    expect(new Set(moves.map((action) => action.track))).toEqual(
      new Set(["rush-prospect-pane: move to"]),
    );
  });
});

describe("rushProspectIsMember", () => {
  const roster = [{ user_id: "u1" }];

  it("reads the roster, and takes a join from an invite at its word", () => {
    const linked = { bid_answered_via: null, user_id: "u1" };
    expect(rushProspectIsMember(linked, roster)).toBe(true);
    expect(rushProspectIsMember(linked, [])).toBe(false);
    expect(rushProspectIsMember(linked, undefined)).toBeNull();
    expect(rushProspectIsMember({ ...linked, user_id: null }, undefined)).toBe(
      false,
    );
    expect(
      rushProspectIsMember({ ...linked, bid_answered_via: "pnm" }, []),
    ).toBe(true);
  });
});

describe("rushCanMarkJoined", () => {
  const ring = (over: Over, access = ALL) =>
    rushCanMarkJoined(rushCandidateFixture(over), STAGES, access, "me");

  it("rings a card in Bid given, for whoever marks bids", () => {
    expect(ring(GIVEN)).toBe(true);
    expect(ring(GIVEN, { ...ALL, bid: false })).toBe(false);
    expect(ring({ ...GIVEN, user_id: "me" })).toBe(false);
    expect(ring({ stage: "bid_ready" })).toBe(false);
    expect(ring(JOINED)).toBe(false);
  });
});

describe("rushCardMoves", () => {
  const moves = (over: Over) =>
    rushCardMoves(rushCandidateFixture(over), STAGES).map((stage) => stage.key);

  it("offers a card the other stages, and one a mark placed only what shows", () => {
    expect(moves({ stage: "met" })).toEqual([
      "new",
      "bid_ready",
      "closed",
      "s_withdrew",
    ]);
    expect(moves(GIVEN)).toEqual(["closed", "s_withdrew"]);
    expect(moves(JOINED)).toEqual([]);
  });
});
