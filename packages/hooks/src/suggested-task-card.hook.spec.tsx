/**
 * `useSuggestedTaskCard` itself (3B7, #7289): one suggestion at a time, the
 * same place in the list once one is decided, Create task asking for who
 * before it sends, Add to next meeting's agenda only with Events on, and
 * every accept carrying the card's guess for the change log.
 */
import { carryOver } from "@repo/chat-core/carry-over";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WaitingTaskSuggestion } from "./use-ai-suggestions";

const JAKE = "11111111-1111-4111-8111-111111111111";
const SAM = "22222222-2222-4222-8222-222222222222";

const MEETING = vi.hoisted(() => ({
  id: "m1",
  event_start_time: new Date(Date.now() - 86_400_000).toISOString(),
}));
const state = vi.hoisted(() => ({
  items: [] as unknown[],
  modules: {} as Record<string, boolean>,
  accept: vi.fn(),
  dismiss: vi.fn(),
  toAgenda: vi.fn(),
  undo: vi.fn(),
  twin: null as unknown,
  permissions: [] as string[],
  events: [] as unknown[],
  listError: false,
  membersPending: false,
}));

vi.mock("./use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-ai-suggestions")>()),
  useAiSuggestions: () =>
    state.listError
      ? { data: undefined, isError: true }
      : { data: { items: state.items, has_more: false }, isError: false },
  useAcceptAiSuggestion: () => ({ mutateAsync: state.accept }),
  useDismissAiSuggestion: () => ({ mutateAsync: state.dismiss }),
  useSendAiSuggestionToNextAgenda: () => ({ mutateAsync: state.toAgenda }),
  useUndoAiSuggestionNextAgenda: () => ({ mutateAsync: state.undo }),
  // By whom is `use-ai-suggestions.hook.spec.tsx`'s.
  useSuggestionDecided: (_id: string, waits: boolean) =>
    waits ? null : "elsewhere",
}));
vi.mock("./similar-tasks", () => ({
  useSimilarTasks: () => ({
    twinOf: () => state.twin,
    keep: vi.fn(),
    known: true,
  }),
}));
vi.mock("./use-members", () => ({
  useMembers: () => ({
    isPending: state.membersPending,
    data: [
      { user_id: JAKE, display_name: "Jake Moreno" },
      { user_id: SAM, display_name: "Sam Whitlock" },
    ],
  }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) =>
      id === JAKE ? "Jake Moreno" : id === SAM ? "Sam Whitlock" : null,
  }),
}));
vi.mock("./use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-meetings")>()),
  useMeeting: () => ({ data: MEETING, isError: false }),
}));
vi.mock("./use-events", () => ({
  useEvents: () => ({ data: state.events }),
}));
vi.mock("./use-user", () => ({
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: { enabled_modules: state.modules } }),
}));

import {
  forgetKeptSuggestionCards,
  useMeetingSuggestion,
  useSuggestedTaskCard,
} from "./suggested-task-card";

function suggestion(
  id: string,
  task: Partial<WaitingTaskSuggestion["task"]>,
  quote: string | null = null,
): WaitingTaskSuggestion {
  return {
    id,
    kind: "task",
    status: "pending",
    source: { type: "meeting", id: "m1" },
    batch_id: "b1",
    task: { title: `Task ${id}`, description: null, ...task },
    points: null,
    new_event: null,
    quote,
    edited: false,
    result_id: null,
    created_at: MEETING.event_start_time,
    expires_at: MEETING.event_start_time,
  } as WaitingTaskSuggestion;
}

beforeEach(() => {
  state.items = [];
  state.modules = {};
  state.accept = vi.fn(async () => ({}));
  state.dismiss = vi.fn(async () => ({}));
  state.toAgenda = vi.fn(async () => ({
    outcome: "placed",
    meeting: {
      id: "e9",
      name: "Chapter",
      start_time: "2026-12-13T23:00:00.000Z",
    },
    source_name: "Chapter",
  }));
  state.undo = vi.fn(async () => undefined);
  state.twin = null;
  state.permissions = [];
  state.events = [];
  state.listError = false;
  state.membersPending = false;
  forgetKeptSuggestionCards();
});

describe("useSuggestedTaskCard", () => {
  it("keeps the picks through a new version loading by itself, and holds none back", async () => {
    state.items = [suggestion("s1", { assignee_id: JAKE })];
    const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
    act(() => result.current!.pickWho({ kind: "people", userIds: [SAM] }));
    const picked = result.current!.whoLabel;
    expect(picked).toBe("Sam Whitlock");
    expect(hasUnsavedWork()).toBe(false);
    carryOver();
    vi.resetModules();
    const next = await import("./suggested-task-card");
    const again = renderHook(() => next.useSuggestedTaskCard(MEETING));
    expect(again.result.current!.whoLabel).toBe(picked);
  });

  it("is null with nothing waiting, or before the minutes are known", () => {
    expect(
      renderHook(() => useSuggestedTaskCard(MEETING)).result.current,
    ).toBeNull();
    state.items = [suggestion("s1", { assignee_id: JAKE })];
    expect(
      renderHook(() => useSuggestedTaskCard(null)).result.current,
    ).toBeNull();
  });

  it("holds the page still while a press is on its way", async () => {
    state.items = ["s1", "s2", "s3"].map((id) =>
      suggestion(id, { assignee_id: JAKE }),
    );
    let land = () => {};
    state.dismiss.mockImplementationOnce(
      () => new Promise<void>((resolve) => (land = () => resolve())),
    );
    const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
    act(() => result.current!.next!());
    expect(result.current).toMatchObject({ at: 1, busy: false });
    let pressed: Promise<unknown> | undefined;
    act(() => {
      pressed = result.current!.alreadyDone();
    });
    expect(result.current).toMatchObject({
      busy: true,
      previous: null,
      next: null,
    });
    await act(async () => {
      land();
      await pressed;
    });
    expect(result.current!.next).not.toBeNull();
    expect(result.current!.previous).not.toBeNull();
  });

  it("says why only when the member did: Already done, or a plain Dismiss", async () => {
    state.items = [suggestion("s1", { assignee_id: JAKE })];
    const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
    await act(async () => {
      expect(await result.current!.alreadyDone()).toBeNull();
    });
    expect(state.dismiss).toHaveBeenLastCalledWith({
      id: "s1",
      reason: "already_done",
    });
    await act(async () => {
      expect(await result.current!.dismiss()).toBeNull();
    });
    expect(state.dismiss).toHaveBeenLastCalledWith({
      id: "s1",
      reason: undefined,
    });

    state.dismiss.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      expect(await result.current!.alreadyDone()).toMatchObject({
        ok: false,
        line: "Couldn't dismiss the suggestion",
      });
    });
  });

  it("shows one at a time, and stays in place when the last one is decided", () => {
    state.items = [
      suggestion("s1", { assignee_id: JAKE }),
      suggestion("s2", { assignee_ids: [JAKE, SAM] }),
    ];
    const { result, rerender } = renderHook(() =>
      useSuggestedTaskCard(MEETING),
    );
    expect(result.current?.count).toBe(2);
    expect(result.current?.previous).toBeNull();
    act(() => result.current?.next?.());
    expect(result.current?.item.id).toBe("s2");
    expect(result.current?.whoLabel).toBe("Jake Moreno and Sam Whitlock");
    // The second is decided and drops out: the card falls back, not to nothing.
    state.items = [suggestion("s1", { assignee_id: JAKE })];
    rerender();
    expect(result.current?.item.id).toBe("s1");
  });

  it("asks who before Create task sends, then sends the pick", async () => {
    state.items = [suggestion("s1", {})];
    const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current!.create();
    });
    expect(outcome).toBeNull();
    expect(state.accept).not.toHaveBeenCalled();
    expect(result.current?.flagged).toBe(true);
    act(() => result.current!.pickWho({ kind: "people", userIds: [SAM] }));
    expect(result.current?.flagged).toBe(false);
    await act(async () => {
      outcome = await result.current!.create();
    });
    expect(outcome).toMatchObject({ ok: true });
    expect(state.accept).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "s1",
        task: expect.objectContaining({ assignee_id: SAM }),
      }),
    );
  });

  it("creates everyone invited as shown, with no who-field", async () => {
    state.items = [
      suggestion("s1", { meeting_invited: true, due_date: "2026-12-20" }),
    ];
    const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
    expect(result.current?.whoLabel).toBe("Everyone invited");
    await act(async () => {
      await result.current!.create();
    });
    expect(state.accept).toHaveBeenCalledWith({ id: "s1" });
  });

  it("sends Frapp's guess with Change before creating's accept", async () => {
    state.items = [suggestion("s1", {}, "Jake to book the bus")];
    const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
    expect(result.current?.whoGuessed).toBe(true);
    expect(result.current?.guessed?.assignee_id).toBe(JAKE);
    await act(async () => {
      await result.current!.createWith({ title: "Book the bus" });
    });
    expect(state.accept).toHaveBeenCalledWith({
      id: "s1",
      task: { title: "Book the bus" },
      guessed: expect.objectContaining({ assignee_id: JAKE }),
    });
  });

  it("offers the next meeting's agenda only with Events on, and undoes it", async () => {
    state.items = [suggestion("s1", { assignee_id: JAKE })];
    state.modules = { events: false };
    expect(
      renderHook(() => useSuggestedTaskCard(MEETING)).result.current?.canAgenda,
    ).toBe(false);
    state.modules = {};
    const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
    expect(result.current?.canAgenda).toBe(true);
    const outcome = await act(async () => result.current!.toAgenda());
    expect(state.toAgenda).toHaveBeenCalledWith("s1");
    if (!outcome.ok) throw new Error("not placed");
    expect(outcome.line).toMatch(/^Added to Chapter/);
    expect(outcome.meetingId).toBe("e9");
    const undone = outcome.undo;
    await act(async () => {
      await undone();
    });
    expect(state.undo).toHaveBeenCalledWith("s1");
  });

  it("says why a refused accept failed", async () => {
    state.items = [suggestion("s1", { assignee_id: JAKE })];
    state.accept = vi.fn(async () => {
      throw { code: "ai.suggestion.decided", status: 409 };
    });
    const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current!.create();
    });
    expect(outcome).toEqual({
      ok: false,
      line: "Couldn't create the task",
      detail: "Another officer already decided this one.",
    });
  });

  describe("the Task / Event switch (#8159)", () => {
    const EVENT_ID = "33333333-3333-4333-8333-333333333333";
    const allowed = () => {
      state.modules = { events: true };
      state.permissions = ["events:create", "members:view"];
    };

    it("starts on Event for an item the minutes wrote as an event, and stays on Task without leave to make events", () => {
      const rush = suggestion("s1", {
        title: "Create event: Rush postering night",
        event: { name: "Rush postering night", date: "2026-12-12" },
      });
      state.items = [rush];
      expect(
        renderHook(() => useSuggestedTaskCard(MEETING)).result.current?.kind,
      ).toBe("task");
      allowed();
      const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
      expect(result.current?.kind).toBe("event");
      expect(result.current?.eventName).toBe("Rush postering night");
      expect(result.current?.eventDay).toBe("2026-12-12");
      expect(result.current?.eventDayGuessed).toBe(true);
    });

    it("names an older line by taking its ask off when switched by hand", () => {
      allowed();
      state.items = [
        suggestion("s1", {
          title: "Create the event for the rush postering night",
          due_date: "2026-12-12",
        }),
      ];
      const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
      expect(result.current?.kind).toBe("task");
      act(() => result.current?.setKind("event"));
      expect(result.current?.kind).toBe("event");
      expect(result.current?.eventName).toBe("Rush postering night");
      expect(result.current?.eventDay).toBe("2026-12-12");
      expect(result.current?.eventDayGuessed).toBe(false);
      act(() => result.current?.pickEventDay("2026-12-13"));
      expect(result.current?.eventDay).toBe("2026-12-13");
    });

    it("seeds New event with the name, day, context and link, and no time", () => {
      allowed();
      state.items = [
        suggestion("s1", {
          title: "Create event: Rush postering night",
          description: "Posters go up across campus.",
          event: { name: "Rush postering night", date: "2026-12-12" },
        }),
      ];
      const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
      const seed = result.current!.eventSeed("https://example.test/minutes");
      expect(seed.key).toBe("suggestion-event:s1:2026-12-12:");
      expect(seed.draft.name).toBe("Rush postering night");
      expect(seed.draft.date).toBe("2026-12-12");
      expect(seed.draft.startTime).toBe("");
      expect(seed.draft.endTime).toBe("");
      expect(seed.draft.description).toContain("Posters go up across campus.");
      expect(seed.draft.description).toContain("https://example.test/minutes");
    });

    it("reads that day's event as the match on the Event side, and Same event records it", async () => {
      allowed();
      state.items = [
        suggestion("s1", {
          title: "Create event: Rush postering night",
          event: { name: "Rush postering night", date: "2026-12-12" },
        }),
      ];
      state.events = [
        {
          id: EVENT_ID,
          name: "Rush postering",
          start_time: new Date("2026-12-12T12:00:00").toISOString(),
        },
      ];
      const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
      expect(result.current?.match).toEqual({
        kind: "event",
        event: expect.objectContaining({ id: EVENT_ID }),
      });
      let outcome: unknown;
      await act(async () => {
        outcome = await result.current!.sameAsMatch();
      });
      expect(state.accept).toHaveBeenCalledWith({
        id: "s1",
        task: { existing_event_id: EVENT_ID },
      });
      expect(outcome).toMatchObject({
        ok: true,
        open: { kind: "event", id: EVENT_ID },
      });
    });

    it("shows the look-alike task on the Task side, and Same task records it", async () => {
      state.items = [suggestion("s1", { assignee_id: JAKE })];
      state.twin = { id: "t9", title: "Task s1", status: "TODO", due: null };
      const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
      expect(result.current?.match).toEqual({
        kind: "task",
        task: expect.objectContaining({ id: "t9" }),
      });
      await act(async () => {
        await result.current!.sameAsMatch();
      });
      expect(state.accept).toHaveBeenCalledWith({
        id: "s1",
        task: { existing_task_id: "t9" },
      });
    });

    it("records a made event, and takes the suggestion down when it can't", async () => {
      allowed();
      state.items = [suggestion("s1", { title: "Create event: Formal" })];
      const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
      let outcome: unknown;
      await act(async () => {
        outcome = await result.current!.madeEvent(EVENT_ID, "Formal");
      });
      expect(state.accept).toHaveBeenCalledWith({
        id: "s1",
        task: { existing_event_id: EVENT_ID },
      });
      expect(outcome).toMatchObject({
        ok: true,
        line: "Created Formal",
        open: { kind: "event", id: EVENT_ID },
      });
      expect(state.dismiss).not.toHaveBeenCalled();

      state.accept.mockRejectedValueOnce(new Error("expired"));
      await act(async () => {
        outcome = await result.current!.madeEvent(EVENT_ID, "Formal");
      });
      expect(state.dismiss).toHaveBeenCalledWith("s1");
      expect(outcome).toMatchObject({ ok: true, line: "Created Formal" });
    });

    it("opens New event on the Time chip's pick, under a key of the day and time", () => {
      allowed();
      state.items = [
        suggestion("s1", {
          title: "Create event: Formal",
          event: { name: "Formal", date: "2026-12-12" },
        }),
      ];
      const { result } = renderHook(() => useSuggestedTaskCard(MEETING));
      act(() => result.current?.pickEventTime("19:00"));
      expect(result.current?.eventTime).toBe("19:00");
      const seed = result.current!.eventSeed(null);
      expect(seed.key).toBe("suggestion-event:s1:2026-12-12:19:00");
      expect(seed.draft.startTime).toBe("19:00");
      expect(seed.draft.endTime).not.toBe("");
    });

    it("keeps its place, side and picks when the card leaves and comes back", () => {
      allowed();
      state.items = [
        suggestion("s1", { assignee_id: JAKE }),
        suggestion("s2", { title: "Plan the formal" }),
      ];
      const first = renderHook(() => useSuggestedTaskCard(MEETING));
      act(() => first.result.current?.next?.());
      act(() => first.result.current?.setKind("event"));
      act(() => first.result.current?.pickEventDay("2026-12-19"));
      first.unmount();
      const again = renderHook(() => useSuggestedTaskCard(MEETING));
      expect(again.result.current?.item.id).toBe("s2");
      expect(again.result.current?.kind).toBe("event");
      expect(again.result.current?.eventDay).toBe("2026-12-19");
    });
  });
});

describe("useMeetingSuggestion", () => {
  const open = (id: string) =>
    renderHook(() => useMeetingSuggestion("m1", id)).result;

  it("is the one asked for, as its card on the minutes stands", () => {
    state.items = [suggestion("s1", {}), suggestion("s2", {})];
    const minutes = renderHook(() => useSuggestedTaskCard(MEETING));
    act(() => minutes.result.current!.next!());
    act(() =>
      minutes.result.current!.pickWho({ kind: "people", userIds: [SAM] }),
    );
    expect(open("s2").current).toMatchObject({
      status: "ready",
      card: { title: "Task s2", whoLabel: "Sam Whitlock" },
    });
  });

  it("waits for the members its guess of who is read from", () => {
    state.membersPending = true;
    state.items = [suggestion("s1", { assignee_id: JAKE })];
    const hook = renderHook(() => useMeetingSuggestion("m1", "s1"));
    expect(hook.result.current).toEqual({ status: "loading" });
    state.membersPending = false;
    hook.rerender();
    expect(hook.result.current).toMatchObject({
      status: "ready",
      card: { whoLabel: "Jake Moreno" },
    });
  });

  it("stays as it opened once it is off the list, and says it was decided", () => {
    state.items = [suggestion("s1", { assignee_id: JAKE })];
    const hook = renderHook(() => useMeetingSuggestion("m1", "s1"));
    expect(hook.result.current).toMatchObject({
      status: "ready",
      decided: null,
    });
    state.items = [];
    hook.rerender();
    expect(hook.result.current).toMatchObject({
      status: "ready",
      decided: "elsewhere",
    });
  });

  it("is gone once someone decided it, and never for a list that didn't load", () => {
    state.items = [suggestion("s2", {})];
    expect(open("s1").current).toEqual({ status: "gone" });
    state.listError = true;
    expect(open("s1").current).toEqual({ status: "error" });
  });
});
