/** @vitest-environment jsdom */
/**
 * What is started ahead is only ever the member's own to open (#7607): a link
 * in a message can point at a place they don't have.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWarmPlace, useWarmRecord } from "./place-reads";
import { AHEAD_QUIET_MS, useReadPagesAhead } from "./read-ahead";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const state = vi.hoisted(() => ({
  chapter: undefined as
    { enabled_modules: Record<string, boolean>; kind: string } | undefined,
  permissions: undefined as string[] | undefined,
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: state.chapter }),
}));
vi.mock("./chapter-gates", () => ({ useMeetingsOn: () => false }));
vi.mock("./use-user", async (original) => ({
  ...(await original<typeof import("./use-user")>()),
  useMyPermissions: () => ({
    data: state.permissions && { permissions: state.permissions },
  }),
}));

const GET = vi.fn(async (path: string) => ({ data: [], path }));
const warm = () =>
  renderHook(() => ({ place: useWarmPlace(), record: useWarmRecord() }), {
    wrapper: createHookWrapper({ client: { GET }, chapterId: "c1" }),
  }).result.current;
const paths = () => GET.mock.calls.map(([path]) => path);

beforeEach(() => {
  GET.mockClear();
  state.chapter = {
    kind: "fraternity",
    enabled_modules: { events: true, rush: true, documents: true },
  };
  state.permissions = ["members:view"];
});

describe("starting reads ahead", () => {
  it("starts a place the member has", async () => {
    warm().place("photos");
    await waitFor(() => expect(paths()).toHaveLength(1));
  });

  it("starts nothing for a place they don't", async () => {
    // `members:view` without `rush:view`.
    warm().place("recruitment");
    state.chapter!.enabled_modules = { events: false };
    const { place, record } = warm();
    place("calendar");
    record({ kind: "event", id: "e1" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(paths()).toEqual([]);
  });

  // A council has no board, and the API refuses it one (#8869).
  it("starts Suggestions for a chapter, never for a council", async () => {
    warm().place("suggestions");
    await waitFor(() => expect(paths()).toEqual(["/v1/suggestions"]));
    state.chapter = { kind: "council", enabled_modules: {} };
    warm().place("suggestions");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(paths()).toHaveLength(1);
  });

  it("starts nothing until what they may open is known", async () => {
    state.permissions = undefined;
    warm().record({ kind: "event", id: "e1" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(paths()).toEqual([]);
  });
});

describe("useReadPagesAhead", () => {
  const QUIET = AHEAD_QUIET_MS * 20;
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const count = (path: string) => paths().filter((it) => it === path).length;
  const open = (queryClient = createTestQueryClient()) => {
    let chapterId = "c1";
    const view = renderHook(({ at }) => useReadPagesAhead(at), {
      initialProps: { at: "/messages" },
      wrapper: createHookWrapper({
        client: { GET },
        queryClient,
        chapterId: () => chapterId,
      }),
    });
    return {
      go: (at: string) => view.rerender({ at }),
      switchTo: (id: string) => {
        chapterId = id;
        view.rerender({ at: "/messages" });
      },
    };
  };
  beforeEach(() => {
    vi.useFakeTimers();
    focusManager.setFocused(true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });

  it("reads the member's own pages, and none they don't have", async () => {
    open();
    await wait(QUIET);
    expect(paths()).toEqual(
      expect.arrayContaining([
        "/v1/events",
        "/v1/documents/summary",
        "/v1/members",
        "/v1/albums",
        "/v1/suggestions",
      ]),
    );
    // No `rush:view`, and a chapter has no council pages.
    for (const path of paths()) expect(path).not.toMatch(/rush|council/);
  });

  it("reads nothing where the browser asks to save data", async () => {
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    open();
    await wait(QUIET);
    expect(paths()).toEqual([]);
  });

  it("looks again as the member moves or comes back, at lists half an hour old", async () => {
    const view = open();
    await wait(QUIET);
    await wait(29 * 60_000);
    view.go("/events");
    await wait(QUIET);
    expect(count("/v1/albums")).toBe(1);
    await wait(2 * 60_000);
    view.go("/documents");
    await wait(QUIET);
    expect(count("/v1/albums")).toBe(2);
    await wait(31 * 60_000);
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await wait(QUIET);
    expect(count("/v1/albums")).toBe(3);
  });

  it("runs once however often they move, and stops for another chapter", async () => {
    const answers: (() => void)[] = [];
    GET.mockImplementation(
      (path) =>
        new Promise((resolve) => {
          answers.push(() => resolve({ data: [], path }));
        }),
    );
    try {
      const view = open();
      await wait(AHEAD_QUIET_MS + 50);
      view.go("/events");
      view.go("/documents");
      await wait(QUIET);
      expect(paths()).toHaveLength(1);
      // The old chapter's run ends there: the next read is the new one's.
      view.switchTo("c2");
      answers[0]?.();
      await wait(QUIET);
      expect(paths()).toEqual(["/v1/events", "/v1/events"]);
    } finally {
      GET.mockImplementation(async (path: string) => ({ data: [], path }));
    }
  });
});
