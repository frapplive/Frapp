/**
 * `useCalendarTaskView` itself (#7460): Suggested reads the suggestions and
 * the minutes that name them only for an officer and only while the Tasks
 * view shows, and the view waits for them so nothing moves as they land.
 */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  suggestions: undefined as unknown,
  suggestionsLoading: false,
  meetings: undefined as unknown,
  meetingsLoading: false,
  suggestionsCalls: [] as unknown[],
  meetingsCalls: [] as unknown[],
}));

vi.mock("./use-point-words", () => ({
  usePointWords: () => ({ point: "point", points: "points" }),
}));
vi.mock("./use-ai-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-ai-suggestions")>()),
  useAiSuggestions: (options: unknown) => {
    state.suggestionsCalls.push(options);
    return {
      data: state.suggestions,
      isLoading: state.suggestionsLoading,
      refetch: vi.fn(),
    };
  },
}));
vi.mock("./use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-meetings")>()),
  useMeetings: (options: unknown) => {
    state.meetingsCalls.push(options);
    return {
      data: state.meetings,
      isError: false,
      isLoading: state.meetingsLoading,
      refetch: vi.fn(),
    };
  },
}));
vi.mock("./use-tasks", () => ({
  useTasks: () => ({ data: [], isError: false, isFetching: false }),
}));
vi.mock("./use-open-tasks", () => ({
  useOpenTasks: () => ({ data: [], refetch: vi.fn() }),
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));
vi.mock("./use-now", () => ({ useNow: () => Date.now() }));
vi.mock("./use-user", () => ({
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  useViewerUserId: () => "me",
}));

import { useCalendarTaskView } from "./calendar-task-view";

const SUGGESTION = {
  id: "s1",
  kind: "task",
  status: "pending",
  source: { type: "meeting", id: "m1" },
  task: { title: "Book the venue" },
};
const MEETING = {
  id: "m1",
  event_id: "e1",
  event_name: "Chapter meeting",
  event_start_time: new Date().toISOString(),
  status: "posted",
};

beforeEach(() => {
  state.permissions = ["tasks:manage"];
  state.suggestions = { items: [SUGGESTION], has_more: false };
  state.suggestionsLoading = false;
  state.meetings = [MEETING];
  state.meetingsLoading = false;
  state.suggestionsCalls = [];
  state.meetingsCalls = [];
});

describe("useCalendarTaskView's Suggested (#7460)", () => {
  it("leads an officer's Tasks with the minutes whose suggestions wait", () => {
    const { result } = renderHook(() => useCalendarTaskView("mine"));
    expect(result.current.sections[0]?.rows[0]).toMatchObject({
      kind: "suggested",
      title: "Chapter meeting",
      opening: { kind: "event", eventId: "e1" },
    });
    expect(state.suggestionsCalls.at(-1)).toEqual({ enabled: true });
    expect(state.meetingsCalls.at(-1)).toEqual({ enabled: true });
  });

  it("reads nothing for a member, and shows them none", () => {
    state.permissions = [];
    const { result } = renderHook(() => useCalendarTaskView("mine"));
    expect(result.current.sections).toEqual([]);
    expect(state.suggestionsCalls.at(-1)).toEqual({ enabled: false });
    expect(state.meetingsCalls.at(-1)).toEqual({ enabled: false });
  });

  it("reads nothing while the Tasks view is hidden", () => {
    renderHook(() => useCalendarTaskView("mine", { enabled: false }));
    expect(state.suggestionsCalls.at(-1)).toEqual({ enabled: false });
    expect(state.meetingsCalls.at(-1)).toEqual({ enabled: false });
  });

  it("holds the view on loading until Suggested and its minutes are read", () => {
    state.suggestionsLoading = true;
    state.suggestions = undefined;
    expect(
      renderHook(() => useCalendarTaskView("mine")).result.current.loading,
    ).toBe(true);
    state.suggestionsLoading = false;
    state.suggestions = { items: [SUGGESTION], has_more: false };
    state.meetings = undefined;
    state.meetingsLoading = true;
    const waiting = renderHook(() => useCalendarTaskView("mine")).result
      .current;
    expect(waiting.loading).toBe(true);
    expect(waiting.sections).toEqual([]);
  });
});

describe("useCalendarTaskView's This time last year (#7811)", () => {
  const LAST_YEAR = {
    id: "ly-event",
    kind: "event",
    status: "pending",
    source: { type: "event", id: "ev-2025" },
    task: null,
    event: {
      name: "Winter Formal",
      last_year_at: new Date(2025, 11, 14, 18).toISOString(),
      last_year_date: null,
      times: 1,
    },
  };

  it("reads the suggestions for an officer who may edit events but not manage tasks, and lists last year's", () => {
    state.permissions = ["events:update"];
    state.suggestions = { items: [LAST_YEAR], has_more: false };
    const { result } = renderHook(() => useCalendarTaskView("mine"));
    expect(state.suggestionsCalls.at(-1)).toEqual({ enabled: true });
    // No minutes are read for them: Suggested is a task manager's.
    expect(state.meetingsCalls.at(-1)).toEqual({ enabled: false });
    expect(result.current.sections.map((s) => s.key)).toEqual(["last-year"]);
  });
});
