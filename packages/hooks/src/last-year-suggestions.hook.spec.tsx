/**
 * Last year's suggestions as both apps decide them (#7811): the answers
 * save the right reason, the form's read waits, fails and latches, and Add
 * to calendar's form opens on last year's event and records what it made.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  useLastYearDecide,
  useLastYearEventForm,
  useLastYearSuggestion,
} from "./last-year-suggestions";

const state = vi.hoisted(() => ({
  items: undefined as unknown[] | undefined,
  listError: false,
  dismiss: vi.fn(),
  accept: vi.fn(),
  accepting: false,
  event: undefined as unknown,
  eventError: false,
}));

vi.mock("./use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-ai-suggestions")>()),
  useAiSuggestions: () => ({
    data: state.items ? { items: state.items } : undefined,
    isError: state.listError,
  }),
  useDismissAiSuggestion: () => ({
    mutateAsync: state.dismiss,
    isPending: false,
    variables: undefined,
  }),
  useAcceptAiSuggestion: () => ({
    mutateAsync: state.accept,
    isPending: state.accepting,
  }),
  // By whom is `use-ai-suggestions.hook.spec.tsx`'s.
  useSuggestionDecided: (_id: string, waits: boolean) =>
    waits ? null : "elsewhere",
}));
vi.mock("./use-events", () => ({
  useEvent: () => ({ data: state.event, isError: state.eventError }),
}));
vi.mock("./use-user", () => ({
  useMyPermissions: () => ({ data: { permissions: ["events:update"] } }),
}));
vi.mock("./event-edit-target", () => ({
  editableEventOf: (read: unknown) => read ?? null,
}));

const eventSuggestion = {
  id: "ly-event",
  kind: "event",
  status: "pending",
  source: { type: "event", id: "ev-2025" },
  task: null,
  event: { name: "Winter Formal", last_year_at: null, times: 1 },
};

beforeEach(() => {
  state.items = undefined;
  state.listError = false;
  state.dismiss.mockReset().mockResolvedValue(undefined);
  state.accept.mockReset().mockResolvedValue(undefined);
  state.event = undefined;
  state.eventError = false;
  state.accepting = false;
});

describe("useLastYearDecide", () => {
  it("saves Already planned as already_doing and Not this year with no reason", async () => {
    const decide = renderHook(() => useLastYearDecide()).result.current;
    let outcome: { ok: boolean; line: string } | undefined;
    await act(async () => {
      outcome = await decide.alreadyPlanned("s1");
    });
    expect(state.dismiss).toHaveBeenLastCalledWith({
      id: "s1",
      reason: "already_doing",
    });
    expect(outcome).toEqual({ ok: true, line: "Noted, it's already planned" });
    await act(async () => {
      outcome = await decide.notThisYear("s1");
    });
    expect(state.dismiss).toHaveBeenLastCalledWith({
      id: "s1",
      reason: undefined,
    });
    expect(outcome).toEqual({
      ok: true,
      line: "Not suggested again this year",
    });
  });

  it("says so when it didn't save", async () => {
    state.dismiss.mockRejectedValue(new Error("offline"));
    const decide = renderHook(() => useLastYearDecide()).result.current;
    let outcome: { ok: boolean } | undefined;
    await act(async () => {
      outcome = await decide.notThisYear("s1");
    });
    expect(outcome?.ok).toBe(false);
  });
});

describe("useLastYearSuggestion", () => {
  it("waits, fails apart from gone, and keeps what it found once taken off the list", () => {
    const { result, rerender } = renderHook(() =>
      useLastYearSuggestion("ly-event"),
    );
    expect(result.current.status).toBe("loading");
    state.listError = true;
    rerender();
    expect(result.current.status).toBe("error");
    state.listError = false;
    state.items = [eventSuggestion];
    rerender();
    expect(result.current).toMatchObject({ status: "ready", decided: null });
    // Off the list it is still what the form opened on, and was decided.
    state.items = [];
    rerender();
    expect(result.current).toMatchObject({
      status: "ready",
      decided: "elsewhere",
    });
  });

  it("answers gone for one not waiting, or not last year's", () => {
    state.items = [
      {
        ...eventSuggestion,
        id: "minutes",
        kind: "task",
        event: null,
        task: { title: "x", last_year_on: null },
      },
    ];
    expect(
      renderHook(() => useLastYearSuggestion("minutes")).result.current.status,
    ).toBe("gone");
    expect(
      renderHook(() => useLastYearSuggestion("other")).result.current.status,
    ).toBe("gone");
  });
});

describe("useLastYearEventForm", () => {
  it("opens on last year's event and records the event it made", () => {
    state.items = [eventSuggestion];
    state.event = {
      name: "Winter Formal 2025",
      start_time: new Date(2025, 11, 14, 18).toISOString(),
      end_time: new Date(2025, 11, 14, 22).toISOString(),
      location: null,
      description: null,
      point_value: null,
      check_in_opens_minutes: null,
      event_type_id: null,
      attendance: {
        is_mandatory: false,
        others_invited: true,
        required_role_ids: [],
        optional_role_ids: [],
        excluded_role_ids: [],
      },
    };
    const form = renderHook(() => useLastYearEventForm("ly-event")).result
      .current;
    expect(form.status).toBe("ready");
    if (form.status !== "ready") return;
    expect(form.template.draft.name).toMatch(/^Winter Formal 20\d\d$/);
    form.made("ev-new");
    expect(state.accept).toHaveBeenCalledWith({
      id: "ly-event",
      eventId: "ev-new",
    });
  });

  it("says it was decided since, unless its own event did it", () => {
    state.items = [eventSuggestion];
    state.event = {
      name: "Winter Formal 2025",
      start_time: new Date(2025, 11, 14, 18).toISOString(),
      end_time: new Date(2025, 11, 14, 22).toISOString(),
      attendance: {
        is_mandatory: false,
        others_invited: true,
        required_role_ids: [],
        optional_role_ids: [],
        excluded_role_ids: [],
      },
    };
    const { result, rerender } = renderHook(() =>
      useLastYearEventForm("ly-event"),
    );
    state.items = [];
    rerender();
    expect(result.current).toMatchObject({ decided: "elsewhere" });
    state.accepting = true;
    rerender();
    expect(result.current).toMatchObject({ decided: null });
  });

  it("says why it can't open", () => {
    state.items = [];
    expect(
      renderHook(() => useLastYearEventForm("ly-event")).result.current,
    ).toEqual({
      status: "failed",
      line: "That suggestion was already decided.",
    });
    state.items = [eventSuggestion];
    state.eventError = true;
    const form = renderHook(() => useLastYearEventForm("ly-event")).result
      .current;
    expect(form.status).toBe("failed");
  });
});
