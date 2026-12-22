import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ASK_COPY, type AskAnswer } from "@repo/validation";
import {
  askAnswerNotes,
  askTurnOffersThinkHarder,
  useAskAnswerActions,
  useAskAnswerNames,
} from "./use-ask-answer-actions";

const state = vi.hoisted(() => ({
  rating: null as "up" | "down" | null,
  reason: null as string | null,
  rate: vi.fn(),
  channels: undefined as unknown,
  read: vi.fn(),
}));
vi.mock("./use-ask-feedback", () => ({
  useAskThumbs: () => ({
    state: { rating: state.rating, reason: state.reason },
    failure: null,
    rate: state.rate,
    giveReason: vi.fn(),
    retry: vi.fn(),
  }),
}));
vi.mock("./use-chat", () => ({
  useChannels: (options: { enabled: boolean }) => {
    state.read(options.enabled);
    return { data: state.channels };
  },
}));

const answer = (over: Partial<AskAnswer> = {}): AskAnswer =>
  ({
    status: "answered",
    text: "Formal moved.",
    citations: [],
    sources: [],
    left_out_messages: 0,
    unlinked_messages: 0,
    unverified_citations: 0,
    truncated: false,
    ask_id: "ask-1",
    report_receipt: "sealed",
    ...over,
  }) as unknown as AskAnswer;

beforeEach(() => {
  state.rating = null;
  state.reason = null;
  state.rate.mockReset();
  state.read.mockReset();
  state.channels = undefined;
});

const row = (over?: Partial<AskAnswer>) =>
  renderHook(() => useAskAnswerActions(answer(over)));

describe("what to know before relying on an answer", () => {
  it("says each only when true", () => {
    expect(askAnswerNotes(answer())).toEqual([]);
    expect(
      askAnswerNotes(answer({ unverified_citations: 1, truncated: true })),
    ).toEqual([ASK_COPY.unverified, ASK_COPY.truncated]);
    expect(askAnswerNotes(answer({ left_out_messages: 2 }))).toHaveLength(1);
  });
});

describe("Think harder", () => {
  it("is offered on a live answer, not on a kept one or the harder one", () => {
    const offers = (turn: Parameters<typeof askTurnOffersThinkHarder>[0]) =>
      askTurnOffersThinkHarder(turn, answer());
    expect(offers({})).toBe(true);
    expect(offers({ kept: true })).toBe(false);
    expect(offers({ effort: "more" })).toBe(false);
  });
});

describe("the row under an answer", () => {
  it("thanks for a thumbs up, and asks why after a thumbs down", () => {
    const hook = row();
    expect(hook.result.current.under).toBeNull();
    state.rating = "up";
    hook.rerender();
    expect(hook.result.current.under).toBe("thanks");
    state.rating = "down";
    hook.rerender();
    expect(hook.result.current.under).toBe("reasons");
  });

  it("folds the reasons away on Not now, and brings them back on another thumbs down", () => {
    state.rating = "down";
    const { result } = row();
    act(() => result.current.dismissOffer());
    expect(result.current.under).toBe("thanks");
    act(() => result.current.rateDown());
    expect(state.rate).toHaveBeenCalledWith("down");
    expect(result.current.under).toBe("reasons");
  });

  it("opens the offer's report on the reason given, and folds the reasons once sent", () => {
    state.rating = "down";
    state.reason = "wrong";
    const { result } = row();
    act(() => result.current.reportFromOffer());
    expect(result.current.reporting?.reason).toEqual(expect.any(String));
    act(() => result.current.onReported());
    expect(result.current.reported).toBe(true);
    expect(result.current.offersReport).toBe(false);
    expect(result.current.under).toBe("thanks");
  });

  it("keeps the reasons when the report came from the menu, which names none", () => {
    state.rating = "down";
    state.reason = "wrong";
    const { result } = row();
    // The offer was opened and left first: the menu's report is its own.
    act(() => result.current.reportFromOffer());
    act(() => result.current.closeReport());
    expect(result.current.reporting).toBeNull();
    act(() => result.current.report());
    expect(result.current.reporting).toEqual({ reason: null });
    act(() => result.current.onReported());
    expect(result.current.under).toBe("reasons");
    expect(result.current.offersReport).toBe(false);
  });

  it("offers no report on an answer that came without its receipt", () => {
    expect(row().result.current.offersReport).toBe(true);
    expect(row({ report_receipt: null }).result.current.offersReport).toBe(
      false,
    );
  });
});

describe("the channels an answer names", () => {
  it("reads the channels only when it names one", () => {
    renderHook(() => useAskAnswerNames(answer()));
    expect(state.read).toHaveBeenLastCalledWith(false);
  });

  it("opens only a channel this member has, and none before the read", () => {
    const hook = renderHook(() => useAskAnswerNames(answer()));
    expect(hook.result.current.canOpenChannel("c-1")).toBe(false);
    state.channels = [{ id: "c-1" }, null];
    hook.rerender();
    expect(hook.result.current.canOpenChannel("c-1")).toBe(true);
    expect(hook.result.current.canOpenChannel("c-2")).toBe(false);
  });
});
