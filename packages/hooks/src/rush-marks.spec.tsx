import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  rushCandidateFixture,
  rushPipelineFixture,
  rushStageFixture,
} from "./rush-fixtures";
import { useRushMarks } from "./rush-marks";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import type { Notice } from "./use-failure-line";
import {
  rushPipelineKeys,
  type RushPipeline,
  type RushPipelineCandidate,
} from "./use-rush-pipeline";

const CHAPTER = "chapter-1";
const STAGES = [
  rushStageFixture("new", "New", "new", 0),
  rushStageFixture("bid_ready", "Bid ready", "bid_ready", 1),
  rushStageFixture("closed", "Closed", "closed", 2),
];
const GIVEN = {
  display_name: "Oscar Lind",
  stage: "bid_ready",
  bid_state: "extended",
  bid_extended_at: "2026-11-20T12:00:00.000Z",
} satisfies Partial<RushPipelineCandidate>;
const REFUSED = { error: { statusCode: 409 } };

type Send = (path: string, init?: unknown) => Promise<unknown>;

function marks(
  over: Partial<RushPipelineCandidate>,
  {
    post = async () => ({}),
    undo = async () => ({}),
    add = true,
  }: { post?: Send; undo?: Send; add?: boolean } = {},
) {
  const candidate = rushCandidateFixture(over);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(
    rushPipelineKeys.pipeline(CHAPTER),
    rushPipelineFixture({ stages: STAGES, candidates: [candidate] }),
  );
  const POST = vi.fn(post);
  const DELETE = vi.fn(undo);
  const PUT = vi.fn<Send>(async () => ({ data: {} }));
  const told: Notice[] = [];
  const failed: string[] = [];
  const view = renderHook(
    () =>
      useRushMarks({
        stages: STAGES,
        access: { add },
        says: {
          failed: (title) => () => failed.push(title),
          tell: (notice) => told.push(notice),
        },
      }),
    {
      wrapper: createHookWrapper({
        client: { POST, DELETE, PUT, GET: vi.fn(async () => ({ data: [] })) },
        queryClient,
        chapterId: CHAPTER,
        userId: "me",
      }),
    },
  );
  const shown = () =>
    queryClient.getQueryData<RushPipeline>(rushPipelineKeys.pipeline(CHAPTER))!
      .candidates[0]!;
  const press = (mark: Parameters<typeof view.result.current.mark>[0]) =>
    act(() => view.result.current.mark(mark, candidate));
  const undoIt = () => act(() => told[0]!.action!.onAction());
  return { ...view, POST, DELETE, PUT, told, failed, shown, press, undoIt };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 10, 12));
});
afterEach(() => vi.useRealTimers());

describe("useRushMarks", () => {
  it("offers Undo for a join, which takes it back", async () => {
    const page = marks(GIVEN);
    page.press("joined");
    await waitFor(() => expect(page.told).toHaveLength(1));
    expect(page.told[0]).toMatchObject({
      line: "Marked Oscar joined",
      action: { label: "Undo" },
    });
    expect(page.shown().bid_state).toBe("accepted");
    page.undoIt();
    page.undoIt();
    await waitFor(() => expect(page.shown().bid_state).toBe("extended"));
    expect(page.DELETE).toHaveBeenCalledTimes(1);
    expect(page.DELETE).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/joined",
      { params: { path: { id: "p1" } } },
    );
  });

  it("puts back the bid and the follow-up when a no is undone", async () => {
    const page = marks({
      ...GIVEN,
      follow_up_on: "2026-12-30",
      follow_up_note: "Dinner",
      follow_up_user_id: "u2",
    });
    page.press("saidNo");
    await waitFor(() => expect(page.told).toHaveLength(1));
    expect(page.told[0]!.line).toBe("Marked that Oscar said no");
    page.undoIt();
    await waitFor(() => expect(page.PUT).toHaveBeenCalled());
    expect(page.DELETE).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/bid/decline",
      { params: { path: { id: "p1" } } },
    );
    expect(page.PUT).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/follow-up",
      {
        params: { path: { id: "p1" } },
        body: { due_on: "2026-12-30", note: "Dinner", for_user_id: "u2" },
      },
    );
    expect(page.failed).toEqual([]);
  });

  it("puts a follow-up whose day has passed back for today", async () => {
    const page = marks({ ...GIVEN, follow_up_on: "2026-12-04" });
    page.press("saidNo");
    await waitFor(() => expect(page.told).toHaveLength(1));
    page.undoIt();
    await waitFor(() => expect(page.PUT).toHaveBeenCalled());
    expect(page.PUT.mock.calls[0]![1]).toMatchObject({
      body: { due_on: "2026-12-10" },
    });
  });

  it("leaves the follow-up to a role that sets them", async () => {
    const page = marks(
      { ...GIVEN, follow_up_on: "2026-12-30" },
      { add: false },
    );
    page.press("saidNo");
    await waitFor(() => expect(page.told).toHaveLength(1));
    page.undoIt();
    await waitFor(() => expect(page.shown().bid_state).toBe("extended"));
    expect(page.PUT).not.toHaveBeenCalled();
  });

  it("says nothing of a mark that stays on the screen, or of one already closed", async () => {
    const given = marks({ ...GIVEN, bid_state: "none", bid_extended_at: null });
    given.press("bidGiven");
    await waitFor(() => expect(given.POST).toHaveBeenCalled());
    await waitFor(() => expect(given.result.current.pending).toBe(false));
    expect(given.told).toEqual([]);

    const closed = marks({ ...GIVEN, stage: "closed" });
    closed.press("joined");
    await waitFor(() => expect(closed.POST).toHaveBeenCalled());
    await waitFor(() => expect(closed.result.current.pending).toBe(false));
    expect(closed.told).toEqual([]);
  });

  it("sends a double press once, and the next one after it settles", async () => {
    let answer = () => {};
    const page = marks(GIVEN, {
      post: () => new Promise((resolve) => (answer = () => resolve({}))),
    });
    page.press("joined");
    page.press("joined");
    await waitFor(() => expect(page.POST).toHaveBeenCalledTimes(1));
    act(() => answer());
    await waitFor(() => expect(page.told).toHaveLength(1));
    page.press("joined");
    await waitFor(() => expect(page.POST).toHaveBeenCalledTimes(2));
  });

  it("says a refused mark, and a refused Undo, in the mark's own words", async () => {
    const refused = marks(GIVEN, { post: async () => REFUSED });
    refused.press("joined");
    await waitFor(() =>
      expect(refused.failed).toEqual(["Couldn't mark them joined"]),
    );
    expect(refused.told).toEqual([]);
    expect(refused.shown().bid_state).toBe("extended");

    const page = marks(GIVEN, { undo: async () => REFUSED });
    page.press("saidNo");
    await waitFor(() => expect(page.told).toHaveLength(1));
    page.undoIt();
    await waitFor(() =>
      expect(page.failed).toEqual(["Couldn't undo that they said no"]),
    );
  });

  it("says a mark whose screen has closed", async () => {
    const page = marks(GIVEN);
    page.press("saidNo");
    page.unmount();
    await waitFor(() => expect(page.told).toHaveLength(1));
  });
});
