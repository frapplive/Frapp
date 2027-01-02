/** @vitest-environment jsdom */
import { carryOver } from "@repo/chat-core/carry-over";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACT_COPY } from "@repo/validation";

const mutations = vi.hoisted(() => ({
  accept: vi.fn(),
  dismiss: vi.fn(),
  audience: vi.fn(),
}));
vi.mock("./use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-ai-suggestions")>()),
  useAcceptAiSuggestion: () => ({
    mutateAsync: mutations.accept,
    isPending: false,
  }),
  useDismissAiSuggestion: () => ({
    mutateAsync: mutations.dismiss,
    isPending: false,
  }),
}));
vi.mock("./use-act", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-act")>()),
  useActEventAudience: () => ({
    mutateAsync: mutations.audience,
    isPending: false,
  }),
}));

import type { AiSuggestion } from "./use-ai-suggestions";
import type { ActResponse } from "./use-act";
import {
  useAskCardKept,
  useAskEventPick,
  useAskProposalCard,
} from "./use-ask-proposal-card";

/**
 * The card hook's presses (#7367): Confirm holds the card busy until it has
 * ended, Dismiss on a card decided elsewhere doesn't call it dismissed, an
 * event the form made is recorded, and what an officer changed outlives the
 * card.
 */

const TASK = {
  id: "s-1",
  kind: "act",
  status: "pending",
  task: { title: "Book the bus", assignee_id: "u-1", due_date: null },
  points: null,
  new_event: null,
} as unknown as AiSuggestion;

function ends() {
  return { onDone: vi.fn(), onCancelled: vi.fn(), onGone: vi.fn() };
}

beforeEach(() => {
  mutations.accept.mockReset();
  mutations.dismiss.mockReset();
  mutations.audience.mockReset();
});

describe("useAskProposalCard", () => {
  it("holds the card busy from Confirm until it has ended, then says it was done", async () => {
    let finish: (value: unknown) => void = () => undefined;
    mutations.accept.mockReturnValue(new Promise((done) => (finish = done)));
    const told = ends();
    const { result } = renderHook(() => useAskProposalCard(TASK, told));
    let confirming: Promise<void> = Promise.resolve();
    act(() => {
      confirming = result.current.confirm({});
    });
    expect(result.current.busy).toBe(true);
    await act(async () => {
      finish({ result: null });
      await confirming;
    });
    expect(result.current.busy).toBe(false);
    expect(told.onDone).toHaveBeenCalledWith(ACT_COPY.created, "tasks", {
      id: null,
      shown: TASK,
    });
  });

  it("calls a card decided on another device gone on Dismiss, not dismissed", async () => {
    mutations.dismiss.mockRejectedValue({ code: "ai.suggestion.decided" });
    const told = ends();
    const { result } = renderHook(() => useAskProposalCard(TASK, told));
    await act(() => result.current.dismiss());
    expect(told.onGone).toHaveBeenCalledWith(TASK);
    expect(told.onCancelled).not.toHaveBeenCalled();
  });

  it("calls a card already expired dismissed, since that is what Dismiss wanted", async () => {
    mutations.dismiss.mockRejectedValue({ code: "ai.suggestion.expired" });
    const told = ends();
    const { result } = renderHook(() => useAskProposalCard(TASK, told));
    await act(() => result.current.dismiss());
    expect(told.onCancelled).toHaveBeenCalledWith(TASK);
  });

  it("records an event the form made, and takes the proposal down when it can't", async () => {
    mutations.accept.mockRejectedValue({ code: "ai.suggestion.incomplete" });
    mutations.dismiss.mockResolvedValue({});
    const told = ends();
    const event = { ...TASK, task: null, new_event: { name: "Formal" } };
    const { result } = renderHook(() =>
      useAskProposalCard(event as unknown as AiSuggestion, told),
    );
    await act(() => result.current.recordMadeEvent("e-1"));
    expect(mutations.accept).toHaveBeenCalledWith({
      id: "s-1",
      newEventId: "e-1",
    });
    expect(mutations.dismiss).toHaveBeenCalledWith("s-1");
    expect(told.onDone).toHaveBeenCalledWith(ACT_COPY.created, "events", {
      id: "e-1",
    });
  });

  // The server makes a change itself when it is accepted, a second time here.
  it.each([
    ["event_change", ACT_COPY.done_event_change],
    ["agenda_items", ACT_COPY.done_agenda],
  ])(
    "takes an %s down once its form has saved, never accepting it",
    async (kind, line) => {
      mutations.dismiss.mockResolvedValue({});
      const told = ends();
      const change = { ...TASK, task: null, [kind]: {} };
      const { result } = renderHook(() =>
        useAskProposalCard(change as unknown as AiSuggestion, told),
      );
      await act(() => result.current.recordMadeEvent("e-1"));
      expect(mutations.accept).not.toHaveBeenCalled();
      expect(mutations.dismiss).toHaveBeenCalledWith("s-1");
      expect(told.onDone).toHaveBeenCalledWith(line, "events", { id: "e-1" });
    },
  );

  it("keeps the card on a refusal, and gives why in its words", async () => {
    mutations.accept.mockRejectedValue({ code: "ai.suggestion.incomplete" });
    const told = ends();
    const { result } = renderHook(() => useAskProposalCard(TASK, told));
    await act(() => result.current.confirm({}));
    expect(result.current.failure?.line).toBe(
      ACT_COPY.refused_confirm["ai.suggestion.incomplete"],
    );
    expect(told.onDone).not.toHaveBeenCalled();
  });
});

describe("useAskEventPick", () => {
  it("sends the pick with the amount it was asked for, keeping the other cards", async () => {
    const next = { status: "proposed" } as ActResponse;
    mutations.audience.mockResolvedValue(next);
    const onProposal = vi.fn();
    const { result } = renderHook(() =>
      useAskEventPick(
        {
          status: "needs_event",
          event_choice: { amount: 5, reason: "Came", events: [] },
        } as unknown as ActResponse,
        onProposal,
      ),
    );
    await act(() => result.current.pick("e-9"));
    expect(mutations.audience).toHaveBeenCalledWith({
      eventId: "e-9",
      amount: 5,
      reason: "Came",
      keepEarlier: true,
    });
    expect(onProposal).toHaveBeenCalledWith(next);
  });
});

describe("useAskCardKept", () => {
  it("keeps what was changed when the card is drawn again", () => {
    const first = renderHook(() =>
      useAskCardKept("s-kept", "targets", ["a", "b"]),
    );
    act(() => first.result.current[1]((was) => was.filter((id) => id !== "b")));
    first.unmount();
    const again = renderHook(() =>
      useAskCardKept("s-kept", "targets", ["a", "b"]),
    );
    expect(again.result.current[0]).toEqual(["a"]);
  });

  it("goes with the app when it loads a new version by itself, and holds none back", async () => {
    const card = renderHook(() => useAskCardKept("s-gone", "points", "5"));
    act(() => card.result.current[1]("10"));
    expect(hasUnsavedWork()).toBe(false);
    carryOver();
    vi.resetModules();
    const next = await import("./use-ask-proposal-card");
    const again = renderHook(() =>
      next.useAskCardKept("s-gone", "points", "5"),
    );
    expect(again.result.current[0]).toBe("10");
  });
});
