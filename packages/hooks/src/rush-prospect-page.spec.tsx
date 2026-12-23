import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  rushCandidateFixture,
  rushPipelineFixture,
  rushStageFixture,
} from "./rush-fixtures";
import { rushPipelineAccess } from "./rush-pipeline";
import type { RushProspectActionKind } from "./rush-prospect-actions";
import { useRushProspectPage } from "./rush-prospect-pane";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  rushPipelineKeys,
  type RushPipelineCandidate,
} from "./use-rush-pipeline";

const CHAPTER = "chapter-1";
const STAGES = [
  rushStageFixture("new", "New", "new", 0),
  rushStageFixture("bid_ready", "Bid ready", "bid_ready", 1),
  rushStageFixture("closed", "Closed", "closed", 2),
];
/** Each kind's own name stands in for the app's symbol. */
const ICONS = Object.fromEntries(
  [
    "bidGiven",
    "bidNotGiven",
    "saidNo",
    "joined",
    "notJoined",
    "invite",
    "close",
    "reopen",
    "move",
  ].map((kind) => [kind, kind]),
) as Record<RushProspectActionKind, string>;

/** The page of one prospect, for a chair who may do everything. */
function page(
  over: Partial<RushPipelineCandidate>,
  {
    post = vi.fn(async () => ({}) as unknown),
    hold = null,
  }: { post?: (path: string) => Promise<unknown>; hold?: string | null } = {},
) {
  let candidate = rushCandidateFixture(over);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(
    rushPipelineKeys.pipeline(CHAPTER),
    rushPipelineFixture({ stages: STAGES, candidates: [candidate] }),
  );
  const GET = vi.fn(async (path: string) => {
    switch (path) {
      case "/v1/users/me":
        return { data: { id: "me" } };
      case "/v1/members/roster":
        return { data: [{ user_id: "me", display_name: "Cole Hartman" }] };
      default:
        return { data: undefined, error: { statusCode: 404 } };
    }
  });
  const said: string[] = [];
  const onMove = vi.fn();
  const view = renderHook(
    () =>
      useRushProspectPage({
        candidate,
        stages: STAGES,
        tags: [],
        access: rushPipelineAccess(["*"]),
        staleDays: 7,
        today: "2026-11-24",
        hold,
        onMove,
        says: {
          failed: (title) => () => said.push(title),
          tell: ({ line }) => said.push(line),
        },
        icons: ICONS,
      }),
    {
      wrapper: createHookWrapper({
        client: { GET, POST: post, DELETE: post },
        queryClient,
        chapterId: CHAPTER,
        userId: "me",
      }),
    },
  );
  const press = (label: string) =>
    act(() => {
      const { main, more } = view.result.current;
      [main, ...more].find((entry) => entry?.label === label)!.onSelect();
    });
  /** The prospect as the pipeline reads them after a write. */
  const become = (next: Partial<RushPipelineCandidate>) => {
    candidate = { ...candidate, ...next };
    view.rerender();
  };
  return { ...view, press, become, onMove, said, post, candidate };
}

describe("useRushProspectPage", () => {
  it("gives each action the app's symbol and its own press name", () => {
    const { result } = page({ stage: "bid_ready", bid_state: "extended" });
    expect(result.current.main).toMatchObject({
      label: "Mark joined",
      icon: "joined",
      track: "rush-prospect-pane: mark joined",
      quiet: false,
      unmet: null,
    });
    expect(result.current.more.map((entry) => entry.icon)).toEqual([
      "saidNo",
      "bidNotGiven",
      "invite",
      "close",
    ]);
  });

  it("marks on one press, and holds the main button until it is saved", async () => {
    let answer = () => {};
    const post = vi.fn(
      () => new Promise((resolve) => (answer = () => resolve({}))),
    );
    const { result, press, onMove } = page({ stage: "bid_ready" }, { post });
    press("Mark bid given");
    await waitFor(() => expect(result.current.main?.pending).toBe(true));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/v1/rush/candidates/{id}/bid", {
        params: { path: { id: "p1" } },
      }),
    );
    expect(onMove).not.toHaveBeenCalled();
    act(() => answer());
    await waitFor(() => expect(result.current.main?.pending).toBe(false));
  });

  it("takes a double tap on the main button once, not as two marks", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { press, become, onMove, post } = page({ stage: "new" });
      press("Move to Bid ready");
      become({ stage: "bid_ready" });
      press("Mark bid given");
      expect(onMove).toHaveBeenCalledTimes(1);
      expect(post).not.toHaveBeenCalled();
      vi.setSystemTime(Date.now() + 1000);
      press("Mark bid given");
      await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    } finally {
      vi.useRealTimers();
    }
  });

  it("says a refused mark, even once the page has closed", async () => {
    const post = vi.fn(async () => ({ error: { statusCode: 409 } }));
    const { press, said, unmount } = page(
      { stage: "bid_ready", bid_state: "extended" },
      { post },
    );
    press("Said no");
    unmount();
    await waitFor(() =>
      expect(said).toEqual(["Couldn't mark that they said no"]),
    );
  });

  it("closes, reopens and moves through the page's own question", () => {
    const open = page({ stage: "new" });
    open.press("Close prospect");
    expect(open.onMove).toHaveBeenLastCalledWith(open.candidate, [STAGES[2]]);
    open.press("Move to Bid ready");
    expect(open.onMove).toHaveBeenLastCalledWith(open.candidate, [STAGES[1]]);

    const closed = page({ stage: "closed", closed_reason: "no_response" });
    expect(closed.result.current.main).toMatchObject({
      label: "Reopen",
      quiet: true,
    });
    closed.press("Reopen");
    expect(closed.onMove).toHaveBeenLastCalledWith(closed.candidate, [
      STAGES[0],
    ]);
  });

  it("opens the invite from the main button of someone who joined", async () => {
    const { result, press } = page({
      stage: "bid_ready",
      bid_state: "accepted",
    });
    expect(result.current.invite.open).toBe(false);
    press("Invite to Frapp");
    await waitFor(() => expect(result.current.invite.open).toBe(true));
    expect(result.current.invite.prospect.candidateId).toBe("p1");
    act(() => result.current.invite.close());
    expect(result.current.invite.open).toBe(false);
  });

  it("greys the main button with the hold's reason and drops the rows", () => {
    const { result } = page({ stage: "new" }, { hold: "Payment is past due." });
    expect(result.current.main?.unmet).toBe("Payment is past due.");
    expect(result.current.more).toEqual([]);
  });
});
