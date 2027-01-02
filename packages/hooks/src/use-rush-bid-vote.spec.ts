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
  BID_VOTE_ANSWER_SEEN_MS,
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

function harness(
  client: Record<string, unknown> = {},
  queryClient = createTestQueryClient(),
) {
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
    council_jobs: null,
    council_invites: [],
    council_requests: [],
    reminders: [],
    bid_vote: {
      vote_id: held.id,
      mode: "until",
      closes_at: held.closes_at,
      left,
    },
    billing: null,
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

/** The app's adapter: every topic joined, with a way to speak on each. */
function channels() {
  type Join = {
    heard: Map<string, (message: { payload?: unknown }) => void>;
    options: Parameters<RushBidVoteAttach>[2];
    release: ReturnType<typeof vi.fn<() => void>>;
  };
  const joins: ({ topic: string } & Join)[] = [];
  const attach = vi.fn<RushBidVoteAttach>((topic, configure, options) => {
    const heard: Join["heard"] = new Map();
    configure({
      on: (_type, { event }, callback) => heard.set(event, callback),
    });
    const release = vi.fn<() => void>();
    joins.push({ topic, heard, options, release });
    return release;
  });
  const last = (topic: string) =>
    joins.filter((join) => join.topic === topic).at(-1);
  return {
    attach,
    last,
    /** The topics joined now, in the order they were. */
    joined: () =>
      joins
        .filter((join) => join.release.mock.calls.length === 0)
        .map((join) => join.topic),
    send: (topic: string, event: string, payload?: unknown) =>
      act(() => last(topic)?.heard.get(event)?.({ payload })),
    up: (topic: string) => act(() => last(topic)?.options.onSubscribed()),
    down: (topic: string) => act(() => last(topic)?.options.onDisconnected()),
  };
}

const CHANGES = "bid-vote:c1";
const COUNTS = "bid-vote-count:v1";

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
    const { queryClient, tell, result } = setup(PUT);
    act(() => result.current(NAME, "yes"));
    act(() => result.current(NAME, "abstain"));
    await waitFor(() =>
      expect(heldName(queryClient)?.viewer_answer).toBe("abstain"),
    );
    expect(PUT).toHaveBeenCalledTimes(1);
    await act(async () => first.settle(refusal));
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(2));
    // The first one failing doesn't undo the second, and isn't said: trying it
    // again would.
    expect(heldName(queryClient)?.viewer_answer).toBe("abstain");
    expect(tell).not.toHaveBeenCalled();
  });

  it("says when the last of two answers isn't saved, once", async () => {
    const { tell, result } = setup(
      vi.fn().mockResolvedValue({ error: { statusCode: 500 } }),
    );
    act(() => result.current(NAME, "yes"));
    act(() => result.current(NAME, "no"));
    await waitFor(() => expect(tell).toHaveBeenCalled());
    await act(async () => {});
    expect(tell).toHaveBeenCalledTimes(1);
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

  it("sends a step that failed once, whatever the app's client does again", async () => {
    const POST = vi.fn().mockResolvedValue({ error: { statusCode: 503 } });
    const queryClient = createTestQueryClient();
    queryClient.setDefaultOptions({ mutations: { retry: 2, retryDelay: 0 } });
    const { wrapper } = harness({ POST }, queryClient);
    const tell = vi.fn();
    const { result } = renderHook(() => useRushBidVoteRunner({ tell }), {
      wrapper,
    });
    await act(async () => {
      expect(await result.current.run({ do: "open", nameId: "n1" })).toBeNull();
    });
    expect(POST).toHaveBeenCalledTimes(1);
    expect(tell).toHaveBeenCalledTimes(1);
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
    const GET = vi.fn().mockResolvedValue({
      data: { yes: [person], no: [], abstain: [], vote_id: "v1" },
    });
    const { wrapper } = harness({ GET });
    const { result, rerender } = renderHook(
      ({ nameId }: { nameId: string | null }) => useRushBidVoteNames(nameId),
      { wrapper, initialProps: { nameId: null } as { nameId: string | null } },
    );
    expect(GET).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      tabs: null,
      voteId: null,
      failed: false,
    });
    rerender({ nameId: "n1" });
    await waitFor(() =>
      expect(result.current.tabs?.map((tab) => tab.label)).toEqual([
        "Yes 1",
        "No 0",
      ]),
    );
    expect(result.current.voteId).toBe("v1");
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
  const RUNS = { viewer_runs: true };
  const settled = (over: Partial<RushBidVoteName> = {}) =>
    name({
      ...AT.closed,
      closed_at: "2026-11-04T20:10:00Z",
      ...over,
    });
  type Props = { voteId: string | null; onScreen: boolean };
  function page(client: Record<string, unknown>, props: Partial<Props> = {}) {
    const { queryClient, wrapper } = harness(client);
    const tell = vi.fn();
    const untell = vi.fn();
    const live = channels();
    const initialProps: Props = { voteId: "v1", onScreen: true, ...props };
    const { result, rerender, unmount } = renderHook(
      ({ voteId, onScreen }: Props) =>
        useRushBidVotePage({
          voteId,
          tell,
          untell,
          attach: live.attach,
          onScreen,
        }),
      { wrapper, initialProps },
    );
    return {
      queryClient,
      live,
      tell,
      untell,
      unmount,
      result,
      show: (next: Partial<Props>) => rerender({ ...initialProps, ...next }),
      /** The vote as the next read has it. */
      moved: (next: RushBidVote) =>
        act(async () => {
          queryClient.setQueryData(
            rushBidVoteKeys.vote(CHAPTER, next.id),
            next,
          );
          // The cache tells its screens a task later.
          await new Promise((drawn) => setTimeout(drawn));
        }),
    };
  }
  const reads = (data: RushBidVote) => ({
    GET: vi.fn().mockResolvedValue({ data }),
  });
  /** The page once it has read `held`. */
  async function ready(
    held: RushBidVote,
    client: Record<string, unknown> = {},
    props: Partial<Props> = {},
  ) {
    const opened = page({ ...reads(held), ...client }, props);
    await waitFor(() => expect(opened.result.current.state).toBe("ready"));
    return opened;
  }

  it("loads, then draws the vote and looks at the name picked", async () => {
    const { result } = page(
      reads(vote({ names: [name(), name({ id: "n2", ...AT.waiting })] })),
    );
    expect(result.current.state).toBe("loading");
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(result.current.view?.steps).toEqual({ at: 1, of: 2 });
    act(() => result.current.look("n2"));
    expect(result.current.view?.stage?.nameId).toBe("n2");
  });

  it("tells a vote that isn't there from a read that failed", async () => {
    const state = async (statusCode: number, wanted: string) => {
      const { result } = page({
        GET: vi.fn().mockResolvedValue({ error: { statusCode } }),
      });
      await waitFor(() => expect(result.current.state).toBe(wanted));
    };
    await state(404, "missing");
    // An address that isn't an id at all: no other go at it would answer.
    await state(400, "missing");
    await state(500, "failed");
    expect(page({ GET: vi.fn() }, { voteId: null }).result.current.state).toBe(
      "missing",
    );
  });

  it("takes down what failed once the member goes on, or the next name is up", async () => {
    const [first, second] = [name(), name({ id: "n2", ...AT.waiting })];
    const { result, untell, moved } = await ready(
      vote({ names: [first, second], ...RUNS }),
      { PUT: vi.fn().mockResolvedValue({ data: {} }) },
    );
    untell.mockClear();
    const stage = result.current.view!.stage!;
    await act(async () => result.current.answer(stage, "yes"));
    expect(untell).toHaveBeenCalledTimes(1);
    const skip = result.current.view!.actions.find((a) => a.key === "skip")!;
    await act(async () => result.current.ask(skip));
    expect(untell).toHaveBeenCalledTimes(2);
    // The name closing leaves it up: it says why the answer didn't count.
    await moved(vote({ names: [settled(), second], ...RUNS }));
    expect(untell).toHaveBeenCalledTimes(2);
    await moved(vote({ names: [settled(), name({ id: "n2" })], ...RUNS }));
    expect(untell).toHaveBeenCalledTimes(3);
  });

  it("forgets a look back once another name has opened and gone", async () => {
    const [first, second] = [settled(), name({ id: "n2", ...AT.waiting })];
    const { result, moved } = await ready(
      vote({ names: [first, second], ...RUNS }),
    );
    act(() => result.current.look("n1"));
    expect(result.current.view?.stage?.nameId).toBe("n1");
    await moved(vote({ names: [first, name({ id: "n2" })], ...RUNS }));
    expect(result.current.view?.stage?.nameId).toBe("n2");
    const skipped = name({
      id: "n2",
      status: "skipped",
      viewer_can_answer: false,
    });
    await moved(vote({ names: [first, skipped], ...RUNS }));
    expect(result.current.view?.stage).toMatchObject({
      nameId: "n2",
      outcome: { word: "Skipped" },
    });
  });

  it("stays on a name that ends without a result, until the next opens", async () => {
    const [first, second] = [settled(), name({ id: "n2" })];
    const third = name({ id: "n3", ...AT.waiting });
    const { result, moved } = await ready(
      vote({ names: [first, second, third], ...RUNS }),
    );
    expect(result.current.view?.stage?.nameId).toBe("n2");
    const gone = { ...second, status: "ended", viewer_can_answer: false };
    await moved(
      vote({ names: [first, gone as RushBidVoteName, third], ...RUNS }),
    );
    expect(result.current.view?.stage).toMatchObject({
      nameId: "n2",
      outcome: { word: "No result" },
    });
    expect(result.current.view?.actions[0]?.key).toBe("next");
    await moved(
      vote({
        names: [first, gone as RushBidVoteName, name({ id: "n3" })],
        ...RUNS,
      }),
    );
    expect(result.current.view?.stage?.nameId).toBe("n3");
  });

  describe("through a vote open for a while, one person at a time", () => {
    const people = (...answers: RushBidVoteName["viewer_answer"][]) =>
      vote({
        mode: "until",
        closes_at: new Date(Date.now() + 86_400_000).toISOString(),
        names: answers.map((viewer_answer, at) =>
          name({ id: `n${at + 1}`, viewer_answer }),
        ),
      });
    const on = ({ result }: Awaited<ReturnType<typeof ready>>) =>
      result.current.view?.stage?.nameId ?? null;
    const say = (
      { result }: Awaited<ReturnType<typeof ready>>,
      answer: "yes" | "no",
    ) =>
      act(async () =>
        result.current.answer(result.current.view!.stage!, answer),
      );
    const PUT = () =>
      vi.fn().mockResolvedValue({ data: { voted: 1, mode: "until" } });

    it("shows an answer for a moment, then the next person, then everybody", async () => {
      const opened = await ready(people(null, null), { PUT: PUT() });
      await say(opened, "yes");
      expect(on(opened)).toBe("n1");
      expect(opened.result.current.view?.stage?.answer).toBe("Yes");
      await waitFor(() => expect(on(opened)).toBe("n2"));
      await say(opened, "no");
      expect(on(opened)).toBe("n2");
      await waitFor(() =>
        expect(opened.result.current.view?.layout).toBe("list"),
      );
    });

    it("moves on from an answer pressed again, and sends nothing", async () => {
      const put = PUT();
      const opened = await ready(people("yes", null), { PUT: put });
      act(() => opened.result.current.look("n1"));
      expect(on(opened)).toBe("n1");
      await say(opened, "yes");
      await waitFor(() => expect(on(opened)).toBe("n2"));
      expect(put).not.toHaveBeenCalled();
    });

    it("comes back to whoever's answer couldn't be saved, never under a press", async () => {
      const sent = later<unknown>();
      const put = PUT().mockReturnValueOnce(sent.promise);
      const opened = await ready(people(null, null), { PUT: put });
      await say(opened, "yes");
      await waitFor(() => expect(on(opened)).toBe("n2"));
      opened.untell.mockClear();
      await act(async () => sent.settle({ error: { statusCode: 500 } }));
      await waitFor(() => expect(opened.tell).toHaveBeenCalledTimes(1));
      expect(opened.untell).not.toHaveBeenCalled();
      // Still the one being answered, and then whoever wasn't saved.
      expect(on(opened)).toBe("n2");
      await say(opened, "no");
      await waitFor(() => expect(on(opened)).toBe("n1"));
    });

    it("keeps the list up while an answer in it is changed", async () => {
      const put = PUT();
      const opened = await ready(people("yes", "yes"), { PUT: put });
      const { view, answer } = opened.result.current;
      expect(view?.layout).toBe("list");
      await act(async () => answer(view!.names[0]!, "no"));
      expect(opened.result.current.view?.layout).toBe("list");
      expect(put).toHaveBeenCalledTimes(1);
    });

    it("stays on somebody looked at while an answer was being shown", async () => {
      const opened = await ready(people(null, null, null), { PUT: PUT() });
      await say(opened, "yes");
      act(() => opened.result.current.look("n3"));
      await new Promise((done) =>
        setTimeout(done, BID_VOTE_ANSWER_SEEN_MS + 100),
      );
      expect(on(opened)).toBe("n3");
    });
  });

  describe("the count", () => {
    const five = () => vote({ names: [name({ voted: 5 })] });

    it("joins the vote's own private topic once the vote is read, and lets it go", async () => {
      const { live, result, unmount } = page(reads(five()));
      expect(live.attach).not.toHaveBeenCalled();
      await waitFor(() => expect(result.current.state).toBe("ready"));
      expect(live.joined()).toEqual([COUNTS]);
      expect(live.last(COUNTS)?.options.private).toBe(true);
      unmount();
      expect(live.joined()).toEqual([]);
      expect(live.attach).toHaveBeenCalledTimes(1);
    });

    it("writes a count of the same round in, keeps the larger, and reads nothing", async () => {
      const { live, queryClient } = await ready(five());
      const count = (payload: unknown) =>
        live.send(COUNTS, BID_VOTE_COUNT_EVENT, payload);
      act(() =>
        queryClient.setQueryData(rushBidVoteKeys.running(CHAPTER), {
          vote: five(),
        }),
      );
      count({ name_id: "n1", round: 1, voted: 6 });
      expect(heldName(queryClient)?.voted).toBe(6);
      expect(runningName(queryClient)?.voted).toBe(6);
      count({ name_id: "n1", round: 1, voted: 4 });
      count({ name_id: "n1", round: 2, voted: 30 });
      count({ name_id: "other", round: 1, voted: 30 });
      count({ name_id: "n1", round: 1, voted: "30" });
      count(undefined);
      expect(heldName(queryClient)?.voted).toBe(6);
      expect(stale(queryClient, rushBidVoteKeys.vote(CHAPTER, "v1"))).toBe(
        false,
      );
    });

    it("isn't joined for a vote that ended, or that isn't theirs", async () => {
      const over = await ready(vote({ status: "ended" }));
      expect(over.live.attach).not.toHaveBeenCalled();
      const { live, result } = page({
        GET: vi.fn().mockResolvedValue({ error: { statusCode: 404 } }),
      });
      await waitFor(() => expect(result.current.state).toBe("missing"));
      expect(live.attach).not.toHaveBeenCalled();
    });

    it("leaves as the vote ends, and while another screen covers the page", async () => {
      const { live, moved, show } = await ready(five());
      show({ onScreen: false });
      expect(live.joined()).toEqual([]);
      show({ onScreen: true });
      expect(live.joined()).toEqual([COUNTS]);
      await moved(vote({ status: "ended" }));
      expect(live.joined()).toEqual([]);
    });

    it("reads the vote again after a drop or time covered, not on the first join", async () => {
      const GET = vi.fn().mockResolvedValue({ data: five() });
      const readTimes = () =>
        GET.mock.calls.filter(([path]) => path === "/v1/rush/bid-votes/{id}")
          .length;
      const { live, show } = await ready(five(), { GET });
      live.up(COUNTS);
      live.down(COUNTS);
      expect(readTimes()).toBe(1);
      live.up(COUNTS);
      await waitFor(() => expect(readTimes()).toBe(2));
      show({ onScreen: false });
      show({ onScreen: true });
      expect(readTimes()).toBe(2);
      live.up(COUNTS);
      await waitFor(() => expect(readTimes()).toBe(3));
    });
  });

  describe("a runner's question", () => {
    const between = () =>
      vote({ names: [settled(), name({ id: "n2", ...AT.waiting })], ...RUNS });
    const open = (voted: number, over: Partial<RushBidVoteName> = {}) =>
      vote({
        names: [name({ voted, ...over }), name({ id: "n2", ...AT.waiting })],
        ...RUNS,
      });
    type Page = Awaited<ReturnType<typeof ready>>;
    const action = ({ result }: Page, key: string) => {
      const { headerAction, actions } = result.current.view!;
      return [headerAction, ...actions].find((each) => each?.key === key)!;
    };
    const ask = (on: Page, key: string) =>
      act(() => on.result.current.ask(action(on, key)));

    it("asks first, then does it once and closes", async () => {
      const POST = vi.fn().mockResolvedValue({ data: open(0, { round: 2 }) });
      const on = await ready(between(), { POST });
      ask(on, "again");
      expect(on.result.current.asked).toMatchObject({
        key: "again",
        confirm: { title: "Vote again on Owen Bradley?", action: "Vote again" },
      });
      expect(POST).not.toHaveBeenCalled();
      act(() => on.result.current.confirm());
      expect(on.result.current.asked).toBeNull();
      act(() => on.result.current.confirm());
      await waitFor(() => expect(POST).toHaveBeenCalledTimes(1));
      expect(POST.mock.lastCall?.[1]).toEqual({
        params: { path: { nameId: "n1" } },
      });
    });

    it("does at once what needs no question", async () => {
      const POST = vi.fn(() => new Promise(() => {}));
      const on = await ready(open(0), { POST });
      ask(on, "skip");
      expect(on.result.current.asked).toBeNull();
      await waitFor(() => expect(POST).toHaveBeenCalledTimes(1));
    });

    it("does nothing on Cancel, or for a control that is held", async () => {
      const POST = vi.fn();
      const on = await ready(open(5), { POST });
      ask(on, "end");
      act(() => on.result.current.cancel());
      expect(on.result.current.asked).toBeNull();
      // Close voting is held until quorum.
      ask(on, "close");
      expect(on.result.current.asked).toBeNull();
      expect(POST).not.toHaveBeenCalled();
    });

    it("waits while there is no connection", async () => {
      const POST = vi.fn();
      const on = await ready(open(5), { POST });
      ask(on, "end");
      act(() => onlineManager.setOnline(false));
      expect(on.result.current.asked).toMatchObject({
        disabled: true,
        why: "You're offline",
      });
      act(() => on.result.current.confirm());
      expect(POST).not.toHaveBeenCalled();
      expect(on.result.current.asked?.key).toBe("end");
    });

    it("says how things stand now, not as they did when it opened", async () => {
      const on = await ready(open(1));
      ask(on, "skip");
      expect(on.result.current.asked?.confirm.body).toContain("1 vote is");
      await on.moved(open(28));
      expect(on.result.current.asked?.confirm.body).toContain("28 votes are");
    });

    it("closes when its action goes, and doesn't come back by itself", async () => {
      const on = await ready(open(5));
      ask(on, "skip");
      await on.moved(between());
      expect(on.result.current.asked).toBeNull();
      await on.moved(open(5));
      expect(on.result.current.asked).toBeNull();
    });

    it("closes once there is nothing to ask", async () => {
      const on = await ready(open(5));
      ask(on, "skip");
      // Opened again by somebody else, with no votes in yet.
      await on.moved(open(0, { round: 2 }));
      expect(on.result.current.asked).toBeNull();
      await on.moved(open(1, { round: 2 }));
      expect(on.result.current.asked).toBeNull();
    });

    it("isn't asked of the next name", async () => {
      const on = await ready(open(5));
      ask(on, "skip");
      await on.moved(
        vote({
          names: [settled(), name({ id: "n2", voted: 9 })],
          ...RUNS,
        }),
      );
      expect(action(on, "skip").confirm).not.toBeNull();
      expect(on.result.current.asked).toBeNull();
    });
  });
});

describe("useRushBidVoteLive", () => {
  function setup({ enabled = true } = {}) {
    const { queryClient, wrapper } = harness();
    hold(queryClient, vote({ names: [name({ voted: 5 })] }));
    const live = channels();
    const { rerender, unmount } = renderHook(
      (props: { enabled: boolean }) =>
        useRushBidVoteLive({ attach: live.attach, enabled: props.enabled }),
      { wrapper, initialProps: { enabled } },
    );
    const isStale = () =>
      stale(queryClient, rushBidVoteKeys.vote(CHAPTER, "v1"));
    return { queryClient, live, rerender, unmount, isStale };
  }

  it("listens for changes on the chapter's own private topic, once, and lets it go", () => {
    const { live, unmount } = setup();
    expect(live.joined()).toEqual([CHANGES]);
    expect(live.last(CHANGES)?.options.private).toBe(true);
    expect([...live.last(CHANGES)!.heard.keys()]).toEqual([CHANGE_EVENT]);
    unmount();
    expect(live.joined()).toEqual([]);
    expect(live.attach).toHaveBeenCalledTimes(1);
    expect(setup({ enabled: false }).live.attach).not.toHaveBeenCalled();
  });

  it("reads the vote, the board and Needs you again on a change", () => {
    const { queryClient, live, isStale } = setup();
    queryClient.setQueryData(rushPipelineKeys.pipeline(CHAPTER), {});
    live.send(CHANGES, CHANGE_EVENT);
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
    const { live, isStale } = setup();
    live.up(CHANGES);
    expect(isStale()).toBe(false);
    live.down(CHANGES);
    expect(isStale()).toBe(false);
    live.up(CHANGES);
    expect(isStale()).toBe(true);
  });

  it("reads again once it is back on, for what it didn't hear", () => {
    const { live, rerender, isStale } = setup();
    live.up(CHANGES);
    rerender({ enabled: false });
    rerender({ enabled: true });
    expect(isStale()).toBe(false);
    live.up(CHANGES);
    expect(isStale()).toBe(true);
  });
});
