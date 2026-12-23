import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BID_VOTE_COUNT_EVENT,
  CHANGE_EVENT,
} from "@repo/chat-core/change-topics";
import { needsYouKeys, type NeedsYouRead } from "./needs-you";
import type { RushBidVote, RushBidVoteName } from "./rush-bid-vote";
import {
  RUSH_BID_VOTE_NAME_AT as AT,
  rushBidVoteFixture,
  rushBidVoteNameFixture,
} from "./rush-fixtures";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  rushBidVoteKeys,
  useAnswerRushBidVote,
  useRunningRushBidVote,
  useRushBidVote,
  useRushBidVoteLive,
  useRushBidVoteNames,
  useRushBidVotePage,
  useRushBidVoteRunner,
  type RushBidVoteAttach,
} from "./use-rush-bid-vote";
import { rushPipelineKeys } from "./use-rush-pipeline";

const CHAPTER = "c1";
const CLOSED = "Voting on this name has closed.";
const refusal = { error: { statusCode: 409, message: CLOSED } };

const name = (over: Partial<RushBidVoteName> = {}) =>
  rushBidVoteNameFixture(over);
const vote = (over: Partial<RushBidVote> = {}) => rushBidVoteFixture(over);

/** A promise the test settles when it wants the answer to land. */
function later<T>() {
  let settle!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

function harness(client: Record<string, unknown> = {}) {
  const queryClient = createTestQueryClient();
  const wrapper = createHookWrapper({
    client: { GET: vi.fn(() => new Promise(() => {})), ...client },
    queryClient,
    chapterId: CHAPTER,
    userId: "me",
  });
  return { queryClient, wrapper };
}

/** The vote as the running one, by its id, and counted on Needs you. */
function hold(queryClient: QueryClient, held: RushBidVote, left = 1) {
  queryClient.setQueryData(rushBidVoteKeys.running(CHAPTER), { vote: held });
  queryClient.setQueryData(rushBidVoteKeys.vote(CHAPTER, held.id), held);
  queryClient.setQueryData<NeedsYouRead>(needsYouKeys.chapter(CHAPTER), {
    asks: [],
    reminders: [],
    bid_vote: {
      vote_id: held.id,
      mode: "until",
      closes_at: held.closes_at,
      left,
    },
  });
}

const heldName = (queryClient: QueryClient, id = "n1") =>
  queryClient
    .getQueryData<RushBidVote>(rushBidVoteKeys.vote(CHAPTER, "v1"))
    ?.names.find((each) => each.id === id);
const runningName = (queryClient: QueryClient) =>
  queryClient.getQueryData<{ vote: RushBidVote | null }>(
    rushBidVoteKeys.running(CHAPTER),
  )?.vote?.names[0];
const needsYou = (queryClient: QueryClient) =>
  queryClient.getQueryData<NeedsYouRead>(needsYouKeys.chapter(CHAPTER))
    ?.bid_vote;
const stale = (queryClient: QueryClient, key: readonly unknown[]) =>
  queryClient.getQueryState(key)?.isInvalidated;

afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe("useRushBidVote", () => {
  it("opens on the running vote already held, and reads it again", async () => {
    const GET = vi.fn().mockResolvedValue({
      data: vote({ names: [name({ voted: 9 })] }),
    });
    const { queryClient, wrapper } = harness({ GET });
    hold(queryClient, vote());
    queryClient.removeQueries({ queryKey: rushBidVoteKeys.votes(CHAPTER) });
    const { result } = renderHook(() => useRushBidVote("v1"), { wrapper });
    expect(result.current.data?.names[0]?.voted).toBe(0);
    await waitFor(() => expect(result.current.data?.names[0]?.voted).toBe(9));
    expect(GET).toHaveBeenCalledWith("/v1/rush/bid-votes/{id}", {
      params: { path: { id: "v1" } },
      signal: expect.any(AbortSignal),
    });
  });

  it("reads an open vote every 15 seconds while it is on screen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const reads = async (status: RushBidVote["status"], onScreen: boolean) => {
      const GET = vi.fn().mockResolvedValue({ data: vote({ status }) });
      const { wrapper } = harness({ GET });
      const { unmount } = renderHook(() => useRushBidVote("v1", { onScreen }), {
        wrapper,
      });
      await act(() => vi.advanceTimersByTimeAsync(31_000));
      unmount();
      return GET.mock.calls.length;
    };
    expect(await reads("open", true)).toBe(3);
    expect(await reads("open", false)).toBe(1);
    expect(await reads("ended", true)).toBe(1);
  });

  it("reads again as a day vote's time comes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const GET = vi.fn().mockResolvedValue({
      data: vote({
        mode: "until",
        closes_at: new Date(Date.now() + 4_000).toISOString(),
      }),
    });
    const { wrapper } = harness({ GET });
    renderHook(() => useRushBidVote("v1"), { wrapper });
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    expect(GET).toHaveBeenCalledTimes(2);
  });

  it("keeps a count and an answer that landed while the read was out", async () => {
    const read = later<unknown>();
    const { queryClient, wrapper } = harness({ GET: () => read.promise });
    hold(queryClient, vote({ names: [name({ voted: 5 })] }));
    const { result } = renderHook(() => useRushBidVote("v1"), { wrapper });
    await waitFor(() => expect(result.current.isFetching).toBe(true));
    act(() => {
      queryClient.setQueryData(
        rushBidVoteKeys.vote(CHAPTER, "v1"),
        vote({ names: [name({ voted: 8, viewer_answer: "yes" })] }),
      );
    });
    await act(async () =>
      read.settle({ data: vote({ names: [name({ voted: 6 })] }) }),
    );
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(heldName(queryClient)).toMatchObject({
      voted: 8,
      viewer_answer: "yes",
    });
  });

  it("takes the read as it is when the name was opened again", async () => {
    const read = later<unknown>();
    const { queryClient, wrapper } = harness({ GET: () => read.promise });
    hold(
      queryClient,
      vote({ names: [name({ voted: 40, viewer_answer: "yes" })] }),
    );
    const { result } = renderHook(() => useRushBidVote("v1"), { wrapper });
    await act(async () =>
      read.settle({ data: vote({ names: [name({ round: 2, voted: 0 })] }) }),
    );
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(heldName(queryClient)).toMatchObject({
      round: 2,
      voted: 0,
      viewer_answer: null,
    });
  });
});

describe("useRunningRushBidVote", () => {
  it("answers null when none is running", async () => {
    const { wrapper } = harness({
      GET: vi.fn().mockResolvedValue({ data: { vote: null } }),
    });
    const { result } = renderHook(() => useRunningRushBidVote(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ vote: null }));
  });

  it("reads nothing while it isn't enabled", () => {
    const GET = vi.fn();
    const { wrapper } = harness({ GET });
    renderHook(() => useRunningRushBidVote({ enabled: false }), { wrapper });
    expect(GET).not.toHaveBeenCalled();
  });
});

describe("useAnswerRushBidVote", () => {
  function setup(
    PUT: ReturnType<typeof vi.fn>,
    held = vote({ mode: "until" }),
  ) {
    const { queryClient, wrapper } = harness({ PUT });
    hold(queryClient, held);
    const tell = vi.fn();
    const { result, unmount } = renderHook(
      () => useAnswerRushBidVote({ tell }),
      { wrapper },
    );
    return { queryClient, tell, result, unmount };
  }
  const NAME = { nameId: "n1", round: 1 };

  it("draws the answer at once, everywhere it shows, and then the count", async () => {
    const sent = later<unknown>();
    const PUT = vi.fn(() => sent.promise);
    const { queryClient, result } = setup(PUT);
    act(() => result.current(NAME, "yes"));
    await waitFor(() =>
      expect(heldName(queryClient)?.viewer_answer).toBe("yes"),
    );
    expect(runningName(queryClient)?.viewer_answer).toBe("yes");
    expect(needsYou(queryClient)).toBeNull();
    expect(heldName(queryClient)?.voted).toBe(0);
    await act(async () => sent.settle({ data: { voted: 12, mode: "until" } }));
    await waitFor(() => expect(heldName(queryClient)?.voted).toBe(12));
    expect(PUT).toHaveBeenCalledWith(
      "/v1/rush/bid-votes/names/{nameId}/ballot",
      { params: { path: { nameId: "n1" } }, body: { answer: "yes" } },
    );
  });

  it("puts it back with the server's reason, and reads again", async () => {
    const { queryClient, tell, result } = setup(
      vi.fn().mockResolvedValue(refusal),
    );
    act(() => result.current(NAME, "no"));
    await waitFor(() => expect(tell).toHaveBeenCalledTimes(1));
    expect(tell).toHaveBeenCalledWith(
      `Couldn't save your vote. ${CLOSED}`,
      "failed",
      undefined,
    );
    expect(heldName(queryClient)?.viewer_answer).toBeNull();
    expect(needsYou(queryClient)?.left).toBe(1);
    expect(stale(queryClient, rushBidVoteKeys.vote(CHAPTER, "v1"))).toBe(true);
  });

  it("puts a changed answer back to the one that was saved", async () => {
    const { queryClient, tell, result } = setup(
      vi.fn().mockResolvedValue({ error: { statusCode: 500 } }),
      vote({ names: [name({ viewer_answer: "yes" })] }),
    );
    act(() => result.current(NAME, "no"));
    await waitFor(() => expect(tell).toHaveBeenCalled());
    expect(heldName(queryClient)?.viewer_answer).toBe("yes");
    // A failure that may pass offers another go.
    expect(tell.mock.calls[0]?.[2]).toBeTypeOf("function");
  });

  it("sends one answer at a time, so the last pressed is the last saved", async () => {
    const first = later<unknown>();
    const PUT = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ data: { voted: 1, mode: "until" } });
    const { queryClient, result } = setup(PUT);
    act(() => result.current(NAME, "yes"));
    act(() => result.current(NAME, "abstain"));
    await waitFor(() =>
      expect(heldName(queryClient)?.viewer_answer).toBe("abstain"),
    );
    expect(PUT).toHaveBeenCalledTimes(1);
    await act(async () => first.settle(refusal));
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(2));
    // The first one failing doesn't undo the second.
    expect(heldName(queryClient)?.viewer_answer).toBe("abstain");
  });

  it("takes no answer offline, and says so", () => {
    const PUT = vi.fn();
    const { queryClient, tell, result } = setup(PUT);
    act(() => onlineManager.setOnline(false));
    act(() => result.current(NAME, "yes"));
    expect(PUT).not.toHaveBeenCalled();
    expect(tell).toHaveBeenCalledWith(
      "Couldn't save your vote. No connection.",
      "failed",
    );
    expect(heldName(queryClient)?.viewer_answer).toBeNull();
  });

  it("keeps the answer out of the address, the keys and what is said", async () => {
    const PUT = vi.fn().mockResolvedValue({ error: { statusCode: 500 } });
    const { queryClient, tell, result, unmount } = setup(PUT);
    const seen: unknown[] = [];
    queryClient.getMutationCache().subscribe((event) => {
      if (event.type === "added") seen.push(event.mutation.options.mutationKey);
    });
    act(() => result.current(NAME, "abstain"));
    await waitFor(() => expect(tell).toHaveBeenCalled());
    const [path, { params }] = PUT.mock.calls[0]!;
    seen.push(
      path,
      params,
      tell.mock.calls.map(([line]) => line),
    );
    seen.push(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey),
    );
    expect(JSON.stringify(seen)).not.toContain("abstain");
    // Nor does it outlive the screen.
    unmount();
    await waitFor(() =>
      expect(queryClient.getMutationCache().getAll()).toEqual([]),
    );
  });
});

describe("useRushBidVoteRunner", () => {
  function setup(POST: ReturnType<typeof vi.fn>, held?: RushBidVote) {
    const { queryClient, wrapper } = harness({ POST });
    if (held) hold(queryClient, held);
    const tell = vi.fn();
    const { result } = renderHook(() => useRushBidVoteRunner({ tell }), {
      wrapper,
    });
    return { queryClient, tell, result };
  }

  it("draws nothing until the server answers with the whole vote", async () => {
    const answered = later<unknown>();
    const POST = vi.fn(() => answered.promise);
    const { queryClient, result } = setup(POST, vote());
    queryClient.setQueryData(rushPipelineKeys.pipeline(CHAPTER), {});
    let done: Promise<unknown> = Promise.resolve();
    act(() => {
      done = result.current.run({ do: "close", nameId: "n1" });
    });
    await waitFor(() => expect(result.current.busy).toBe(true));
    expect(heldName(queryClient)?.status).toBe("open");
    const closed = vote({ names: [name(AT.closed)] });
    await act(async () => {
      answered.settle({ data: closed });
      expect(await done).toEqual(closed);
    });
    expect(heldName(queryClient)?.status).toBe("closed");
    expect(runningName(queryClient)?.status).toBe("closed");
    expect(needsYou(queryClient)).toBeNull();
    // Its result is a line in the prospect's history.
    expect(stale(queryClient, rushPipelineKeys.pipeline(CHAPTER))).toBe(true);
  });

  it("sends each step to its own address", async () => {
    const POST = vi.fn().mockResolvedValue({ data: vote() });
    const { result } = setup(POST);
    const names = "/v1/rush/bid-votes/names/{nameId}";
    const votes = "/v1/rush/bid-votes/{id}";
    const steps = [
      [{ do: "open", nameId: "n1" }, `${names}/open`],
      [{ do: "close", nameId: "n1" }, `${names}/close`],
      [{ do: "skip", nameId: "n1" }, `${names}/skip`],
      [{ do: "closeDay", voteId: "v1" }, `${votes}/close`],
      [{ do: "extend", voteId: "v1" }, `${votes}/extend`],
      [{ do: "end", voteId: "v1" }, `${votes}/end`],
    ] as const;
    for (const [step, path] of steps) {
      await act(async () => void (await result.current.run(step)));
      expect(POST.mock.lastCall?.[0]).toBe(path);
    }
    await act(async () => void (await result.current.start({ mode: "room" })));
    expect(POST.mock.lastCall).toEqual([
      "/v1/rush/bid-votes",
      { body: { mode: "room" } },
    ]);
    const results = [{ candidate_id: "p1", passed: true }];
    await act(async () => void (await result.current.enterResults(results)));
    expect(POST.mock.lastCall).toEqual([
      "/v1/rush/bid-votes/results",
      { body: { results } },
    ]);
  });

  it("sends nothing twice", async () => {
    const answered = later<unknown>();
    const POST = vi.fn(() => answered.promise);
    const { result } = setup(POST);
    await act(async () => {
      const first = result.current.start({ mode: "room" });
      expect(await result.current.start({ mode: "room" })).toBeNull();
      answered.settle({ data: vote() });
      expect((await first)?.id).toBe("v1");
    });
    expect(POST).toHaveBeenCalledTimes(1);
  });

  it("clears the running vote once it ends, and leaves another alone", async () => {
    const ended = { data: vote({ status: "ended" }) };
    const { queryClient, result } = setup(
      vi.fn().mockResolvedValue(ended),
      vote(),
    );
    const running = () =>
      queryClient.getQueryData<{ vote: RushBidVote | null }>(
        rushBidVoteKeys.running(CHAPTER),
      )?.vote;
    await act(
      async () => void (await result.current.run({ do: "end", voteId: "v1" })),
    );
    expect(running()).toBeNull();
    // Results entered while a vote runs are another vote's.
    act(() => hold(queryClient, vote({ id: "v2" })));
    await act(
      async () =>
        void (await result.current.enterResults([
          { candidate_id: "p1", passed: true },
        ])),
    );
    expect(running()?.id).toBe("v2");
  });

  it("says a refusal in the server's words and reads the vote again", async () => {
    const { queryClient, tell, result } = setup(
      vi.fn().mockResolvedValue(refusal),
      vote(),
    );
    await act(async () => {
      expect(
        await result.current.run({ do: "close", nameId: "n1" }),
      ).toBeNull();
    });
    expect(tell).toHaveBeenCalledWith(
      `Couldn't close voting. ${CLOSED}`,
      "failed",
      undefined,
    );
    expect(stale(queryClient, rushBidVoteKeys.running(CHAPTER))).toBe(true);
  });
});

describe("useRushBidVoteNames", () => {
  const person = { user_id: "u1", display_name: "Brandon Yee" };

  it("reads who voted only once the panel is open", async () => {
    const GET = vi
      .fn()
      .mockResolvedValue({ data: { yes: [person], no: [], abstain: [] } });
    const { wrapper } = harness({ GET });
    const { result, rerender } = renderHook(
      ({ nameId }: { nameId: string | null }) => useRushBidVoteNames(nameId),
      { wrapper, initialProps: { nameId: null } as { nameId: string | null } },
    );
    expect(GET).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ tabs: null, failed: false });
    rerender({ nameId: "n1" });
    await waitFor(() =>
      expect(result.current.tabs?.map((tab) => tab.label)).toEqual([
        "Yes 1",
        "No 0",
      ]),
    );
  });

  it("says it failed", async () => {
    const { wrapper } = harness({
      GET: vi.fn().mockResolvedValue({ error: { statusCode: 500 } }),
    });
    const { result } = renderHook(() => useRushBidVoteNames("n1"), { wrapper });
    await waitFor(() => expect(result.current.failed).toBe(true));
  });
});

describe("useRushBidVotePage", () => {
  const page = (
    GET: ReturnType<typeof vi.fn>,
    voteId: string | null = "v1",
  ) => {
    const { wrapper } = harness({ GET });
    const tell = vi.fn();
    return renderHook(() => useRushBidVotePage({ voteId, tell }), { wrapper })
      .result;
  };

  it("loads, then draws the vote and looks at the name picked", async () => {
    const result = page(
      vi.fn().mockResolvedValue({
        data: vote({
          names: [name(), name({ id: "n2", position: 2, ...AT.waiting })],
        }),
      }),
    );
    expect(result.current.state).toBe("loading");
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(result.current.view?.place).toBe("1 of 2");
    act(() => result.current.look("n2"));
    expect(result.current.view?.stage?.nameId).toBe("n2");
  });

  it("tells a vote that isn't there from a read that failed", async () => {
    const gone = page(
      vi.fn().mockResolvedValue({ error: { statusCode: 404 } }),
    );
    await waitFor(() => expect(gone.current.state).toBe("missing"));
    const failed = page(
      vi.fn().mockResolvedValue({ error: { statusCode: 500 } }),
    );
    await waitFor(() => expect(failed.current.state).toBe("failed"));
    expect(page(vi.fn(), null).current.state).toBe("missing");
  });
});

describe("useRushBidVoteLive", () => {
  function setup({ enabled = true } = {}) {
    const { queryClient, wrapper } = harness();
    hold(queryClient, vote({ names: [name({ voted: 5 })] }));
    const heard = new Map<string, (message: { payload?: unknown }) => void>();
    const release = vi.fn();
    const attach = vi.fn<RushBidVoteAttach>((_topic, configure) => {
      configure({
        on: (_type, { event }, callback) => heard.set(event, callback),
      });
      return release;
    });
    const { unmount } = renderHook(
      () => useRushBidVoteLive({ attach, enabled }),
      { wrapper },
    );
    const count = (payload: unknown) =>
      act(() => heard.get(BID_VOTE_COUNT_EVENT)?.({ payload }));
    const isStale = () =>
      stale(queryClient, rushBidVoteKeys.vote(CHAPTER, "v1"));
    return { queryClient, attach, release, unmount, heard, count, isStale };
  }

  it("listens on the chapter's own private topic, once, and lets it go", () => {
    const { attach, release, unmount } = setup();
    expect(attach).toHaveBeenCalledTimes(1);
    expect(attach.mock.calls[0]?.[0]).toBe("bid-vote:c1");
    expect(attach.mock.calls[0]?.[2].private).toBe(true);
    unmount();
    expect(release).toHaveBeenCalledTimes(1);
    expect(setup({ enabled: false }).attach).not.toHaveBeenCalled();
  });

  it("writes a count of the same round in, keeps the larger, and reads nothing", () => {
    const { queryClient, count, isStale } = setup();
    count({ name_id: "n1", round: 1, voted: 6 });
    expect(heldName(queryClient)?.voted).toBe(6);
    expect(runningName(queryClient)?.voted).toBe(6);
    count({ name_id: "n1", round: 1, voted: 4 });
    count({ name_id: "n1", round: 2, voted: 30 });
    count({ name_id: "other", round: 1, voted: 30 });
    count({ name_id: "n1", round: 1, voted: "30" });
    count(undefined);
    expect(heldName(queryClient)?.voted).toBe(6);
    expect(isStale()).toBe(false);
  });

  it("reads the vote, the board and Needs you again on a change", () => {
    const { queryClient, heard, isStale } = setup();
    queryClient.setQueryData(rushPipelineKeys.pipeline(CHAPTER), {});
    act(() => heard.get(CHANGE_EVENT)?.({}));
    expect(isStale()).toBe(true);
    for (const key of [
      rushBidVoteKeys.running(CHAPTER),
      rushPipelineKeys.pipeline(CHAPTER),
      needsYouKeys.chapter(CHAPTER),
    ]) {
      expect(stale(queryClient, key), key.join("/")).toBe(true);
    }
  });

  it("reads again after a drop, and not on the first join", () => {
    const { attach, isStale } = setup();
    const { onSubscribed, onDisconnected } = attach.mock.calls[0]![2];
    act(() => onSubscribed());
    expect(isStale()).toBe(false);
    act(() => onDisconnected());
    expect(isStale()).toBe(false);
    act(() => onSubscribed());
    expect(isStale()).toBe(true);
  });
});
