/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  useRecordMentionOptions,
  useRecordMentionsOn,
} from "./record-mentions";

/**
 * The `+` list's own hooks (#6843), which the phone's composer will read as
 * web's does: which kinds are on, which reads run, and the rows they make.
 */
const state = vi.hoisted(() => ({
  chapter: undefined as
    { enabled_modules?: Record<string, boolean> } | undefined,
  events: [] as { id: string; name: string; start_time: string }[],
  documents: [] as { id: string; title: string; created_at: string }[],
  tasks: [] as unknown[],
  enabled: {} as Record<string, boolean | undefined>,
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: state.chapter }),
}));
vi.mock("./use-events", () => ({
  useEvents: (options?: { enabled?: boolean }) => {
    state.enabled.events = options?.enabled;
    return { data: state.events, isLoading: false };
  },
}));
vi.mock("./use-documents", () => ({
  useDocuments: (options?: { enabled?: boolean }) => {
    state.enabled.documents = options?.enabled;
    return { data: state.documents, isLoading: false };
  },
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useTasks: (options?: { enabled?: boolean }) => {
    state.enabled.tasks = options?.enabled;
    return { data: state.tasks, isLoading: false };
  },
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: () => null }),
}));

const now = new Date("2026-11-28T12:00:00");

beforeEach(() => {
  state.chapter = { enabled_modules: {} };
  state.events = [
    {
      id: "e1",
      name: "Risk committee meeting",
      start_time: "2026-12-01T19:00:00",
    },
  ];
  state.documents = [
    {
      id: "d1",
      title: "Risk management policy",
      created_at: "2026-11-01T00:00:00Z",
    },
  ];
  state.tasks = [{ id: "t1", title: "Ride list for formal", status: "TODO" }];
  state.enabled = {};
});

const kinds = (query: string | null) =>
  renderHook(() =>
    useRecordMentionOptions(query, now),
  ).result.current.options.map((row) => row.kind);

describe("useRecordMentionsOn", () => {
  it("is all off until the chapter is read, so + never opens a list that then vanishes", () => {
    state.chapter = undefined;
    expect(renderHook(() => useRecordMentionsOn()).result.current).toEqual({
      tasks: false,
      events: false,
      documents: false,
      any: false,
    });
  });

  it("offers each kind while the chapter has its module on", () => {
    state.chapter = { enabled_modules: { tasks: false, documents: false } };
    expect(renderHook(() => useRecordMentionsOn()).result.current).toEqual({
      tasks: false,
      events: true,
      documents: false,
      any: true,
    });
    state.chapter = {
      enabled_modules: { tasks: false, events: false, documents: false },
    };
    expect(renderHook(() => useRecordMentionsOn()).result.current.any).toBe(
      false,
    );
  });
});

describe("useRecordMentionOptions", () => {
  it("lists an event, a task and a document, in the board's order, from each kind's own read", () => {
    const { result } = renderHook(() => useRecordMentionOptions("ri", now));
    expect(result.current.options).toEqual([
      { kind: "event", event: state.events[0] },
      {
        kind: "task",
        task: expect.objectContaining({
          id: "t1",
          title: "Ride list for formal",
        }),
      },
      { kind: "document", document: state.documents[0] },
    ]);
    expect(state.enabled).toEqual({
      events: true,
      documents: true,
      tasks: true,
    });
  });

  it("reads nothing and lists nothing while the list is shut", () => {
    expect(kinds(null)).toEqual([]);
    expect(state.enabled).toEqual({
      events: false,
      documents: false,
      tasks: false,
    });
  });

  it("neither reads nor offers a kind the chapter has off", () => {
    state.chapter = { enabled_modules: { events: false, documents: false } };
    expect(kinds("")).toEqual(["task"]);
    expect(state.enabled).toEqual({
      events: false,
      documents: false,
      tasks: true,
    });
    state.chapter = { enabled_modules: { tasks: false } };
    expect(kinds("")).toEqual(["event", "document"]);
    expect(state.enabled.tasks).toBe(false);
  });
});
