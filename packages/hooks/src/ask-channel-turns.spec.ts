import { describe, expect, it } from "vitest";
import {
  askChannelPlaces,
  askStagedLine,
  askTurnPostState,
  createAskTurnsStore,
  type AskPostStage,
} from "./ask-channel-turns";
import type { AskExchange } from "./use-ask";

function turn(id: string, channelId: string | null, extra = {}): AskExchange {
  return {
    id,
    question: "q",
    phase: "working",
    step: null,
    preview: "",
    answer: null,
    proposal: null,
    resolution: null,
    failure: null,
    ...(channelId
      ? { origin: { channelId, at: "2026-12-13T12:00:00Z", after: null } }
      : {}),
    ...extra,
  } as AskExchange;
}

/** The turns a channel draws (#7370), shared by both new chats. */
describe("askChannelPlaces", () => {
  it("lists this channel's turns, and keeps the same list while only answers change", () => {
    const first = [turn("t1", "c1"), turn("t2", "c2"), turn("t3", null)];
    const places = askChannelPlaces(first, "c1", []);
    expect(places.map((place) => place.id)).toEqual(["t1"]);
    // A word of the answer arrived: a new exchange object, the same origin.
    const streamed = first.map((exchange) => ({ ...exchange, preview: "F" }));
    expect(askChannelPlaces(streamed, "c1", places)).toBe(places);
  });

  it("gives a new list once a turn is added or dismissed", () => {
    const exchanges = [turn("t1", "c1")];
    const places = askChannelPlaces(exchanges, "c1", []);
    const added = askChannelPlaces(
      [...exchanges, turn("t2", "c1")],
      "c1",
      places,
    );
    expect(added.map((place) => place.id)).toEqual(["t1", "t2"]);
    const gone = askChannelPlaces(
      [
        turn("t1", "c1", {
          origin: { channelId: "c1", at: "x", dismissed: true },
        }),
      ],
      "c1",
      added,
    );
    expect(gone).toEqual([]);
  });

  it("lists nothing with no channel", () => {
    expect(askChannelPlaces([turn("t1", "c1")], null, [])).toEqual([]);
  });
});

describe("createAskTurnsStore", () => {
  it("tells its readers only when the turns change", () => {
    const store = createAskTurnsStore();
    let heard = 0;
    const stop = store.subscribe(() => (heard += 1));
    const turns = [turn("t1", "c1")];
    store.set(turns);
    store.set(turns);
    expect(heard).toBe(1);
    expect(store.get()).toBe(turns);
    stop();
    store.set([]);
    expect(heard).toBe(1);
  });
});

describe("askStagedLine", () => {
  it("is the answer's first line of words, without its markdown", () => {
    expect(
      askStagedLine({
        text: "\n**Formal** is Saturday.\nIt moved.",
      } as never),
    ).toBe("Formal is Saturday.");
    expect(askStagedLine(null)).toBe("");
  });
});

describe("askTurnPostState", () => {
  const answered = turn("t1", "c1", {
    phase: "done",
    answer: {
      status: "answered",
      text: "Saturday.",
      citations: [{ index: 1 }],
      sources: [],
      report_receipt: "r",
      read_chat: false,
    },
  });
  const stage = (
    turnId: string | null,
    phase: AskPostStage["flow"]["stage"],
    error: string | null = null,
  ) =>
    ({
      turnId,
      turn: null,
      flow: { stage: phase, restricted: [], changed: false, error },
      posted: 0,
      stage: () => undefined,
      cancel: () => undefined,
    }) as unknown as AskPostStage;

  it("offers Post, then checking, then nothing while it waits in the strip", () => {
    expect(askTurnPostState(answered, stage(null, "idle"))).toEqual({
      kind: "post",
      error: null,
    });
    expect(askTurnPostState(answered, stage("t1", "checking")).kind).toBe(
      "checking",
    );
    expect(askTurnPostState(answered, stage("t1", "confirm")).kind).toBe(
      "waiting",
    );
  });

  it("puts Post back with why after a check that failed", () => {
    expect(askTurnPostState(answered, stage("t1", "idle", "down"))).toEqual({
      kind: "post",
      error: "down",
    });
  });

  it("offers nothing on a turn still answering, or without a stage", () => {
    expect(askTurnPostState(turn("t2", "c1"), stage(null, "idle")).kind).toBe(
      "none",
    );
    expect(askTurnPostState(answered, null).kind).toBe("none");
  });
});
