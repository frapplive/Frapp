import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RUSH_REQUIRED_VISIBLE_CATEGORIES } from "@repo/validation";
import {
  rushCandidateFixture,
  rushPipelineFixture,
  rushStageFixture,
} from "./rush-fixtures";
import { rushKeys } from "./rush-keys";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { useRushStageEditor } from "./use-rush-stage-editor";
import {
  rushPipelineKeys,
  useCreateRushTag,
  useDeleteRushTag,
  useRenameRushTag,
  useRushMark,
  useRushPipeline,
  useSaveRushStages,
  useSetRushCandidateTags,
  type RushMark,
  type RushPipeline,
  type RushPipelineCandidate,
  type RushStage,
} from "./use-rush-pipeline";

const CHAPTER = "chapter-1";

function pipeline(tagIds: string[]): RushPipeline {
  return rushPipelineFixture({
    candidates: [
      rushCandidateFixture({
        id: "cand-1",
        display_name: "Jane",
        created_by_name: "U",
        tag_ids: tagIds,
      }),
    ],
  });
}

/**
 * Tag writes (#5924): each tap builds on the cache, not on what was last
 * drawn, and the writes run one at a time, so quick taps on the phone's
 * multi-pick sheet can't lose a tag.
 */
describe("useSetRushCandidateTags", () => {
  it("builds a second quick tap on the first, and sends the writes in order", async () => {
    const resolvers: Array<() => void> = [];
    const PUT = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvers.push(() => resolve({ data: { tag_ids: [] } }));
        }),
    );
    const GET = vi.fn().mockResolvedValue({ data: pipeline(["a", "b"]) });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(rushPipelineKeys.pipeline(CHAPTER), pipeline([]));
    const wrapper = createHookWrapper({
      client: { PUT, GET },
      queryClient,
      chapterId: CHAPTER,
    });
    const { result } = renderHook(() => useSetRushCandidateTags(), {
      wrapper,
    });

    act(() => {
      result.current.change({ candidateId: "cand-1", toggle: "a" });
      result.current.change({ candidateId: "cand-1", toggle: "b" });
    });

    expect(
      queryClient.getQueryData<RushPipeline>(rushPipelineKeys.pipeline(CHAPTER))
        ?.candidates[0]?.tag_ids,
    ).toEqual(["a", "b"]);
    // The second write waits for the first.
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(1));
    expect(PUT).toHaveBeenLastCalledWith(
      "/v1/rush/candidates/{id}/tags",
      expect.objectContaining({ body: { tag_ids: ["a"] } }),
    );
    resolvers[0]!();
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(2));
    expect(PUT).toHaveBeenLastCalledWith(
      "/v1/rush/candidates/{id}/tags",
      expect.objectContaining({ body: { tag_ids: ["a", "b"] } }),
    );
    // Nothing is read back while a later write is still out.
    expect(GET).not.toHaveBeenCalled();
    resolvers[1]!();
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });

  it("untags with a second toggle of the same tag", () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(
      rushPipelineKeys.pipeline(CHAPTER),
      pipeline(["a"]),
    );
    const PUT = vi.fn(() => new Promise(() => undefined));
    const wrapper = createHookWrapper({
      client: { PUT, GET: vi.fn() },
      queryClient,
      chapterId: CHAPTER,
    });
    const { result } = renderHook(() => useSetRushCandidateTags(), {
      wrapper,
    });
    act(() => result.current.change({ candidateId: "cand-1", toggle: "a" }));
    expect(
      queryClient.getQueryData<RushPipeline>(rushPipelineKeys.pipeline(CHAPTER))
        ?.candidates[0]?.tag_ids,
    ).toEqual([]);
  });
});

/**
 * The chapter's own stages and tags: what the server answered is in the list
 * even when the read after it never comes (#9490).
 */
describe("the stages' and tags' writes, when the read after them fails", () => {
  const setUp = <T,>(client: Record<string, unknown>, hook: () => T) => {
    const queryClient = createTestQueryClient();
    const key = rushPipelineKeys.pipeline(CHAPTER);
    queryClient.setQueryData(key, {
      ...pipeline(["t1", "t2"]),
      tags: [TAG("t1", "Legacy"), TAG("t2", "Athlete")],
    });
    const { result } = renderHook(hook, {
      wrapper: createHookWrapper({
        client: {
          GET: vi.fn().mockResolvedValue({ error: new Error("down") }),
          ...client,
        },
        queryClient,
        chapterId: CHAPTER,
      }),
    });
    const read = () => queryClient.getQueryData<RushPipeline>(key)!;
    return { result, read };
  };
  const TAG = (id: string, label: string) => ({
    id,
    chapter_id: CHAPTER,
    label,
    created_at: "",
  });

  it("adds, renames and deletes a tag, off its prospects too", async () => {
    const { result, read } = setUp(
      {
        POST: vi.fn().mockResolvedValue({ data: TAG("t3", "Transfer") }),
        PATCH: vi.fn().mockResolvedValue({ data: TAG("t1", "Alumni kid") }),
        DELETE: vi.fn().mockResolvedValue({}),
      },
      () => ({
        add: useCreateRushTag(),
        rename: useRenameRushTag(),
        remove: useDeleteRushTag(),
      }),
    );
    await act(() => result.current.add.mutateAsync("Transfer"));
    await act(() =>
      result.current.rename.mutateAsync({ tagId: "t1", label: "Alumni kid" }),
    );
    await act(() => result.current.remove.mutateAsync("t2"));
    expect(read().tags.map(({ label }) => label)).toEqual([
      "Alumni kid",
      "Transfer",
    ]);
    expect(read().candidates[0]!.tag_ids).toEqual(["t1"]);
  });

  it("sends a stage just added with its id the next time", async () => {
    const PUT = vi.fn(async (_path: string, sent: { body: unknown }) => ({
      data: (sent.body as { stages: RushStage[] }).stages.map((stage) => ({
        ...rushStageFixture(stage.label, stage.label, stage.category),
        ...stage,
        id: stage.id ?? `new ${stage.label}`,
      })),
    }));
    const onError = vi.fn();
    const { result, read } = setUp({ PUT }, () =>
      useRushStageEditor(
        useRushPipeline().data?.stages ?? [],
        useSaveRushStages(),
        onError,
      ),
    );
    await act(async () =>
      result.current.change(
        [...RUSH_REQUIRED_VISIBLE_CATEGORIES, "met" as const].map(
          (category) => ({
            rowKey: category,
            label: category,
            category,
            hidden: false,
          }),
        ),
      ),
    );
    await waitFor(() =>
      expect(read().stages.map(({ id }) => id)).toContain("new met"),
    );
    await act(async () =>
      result.current.change(
        result.current.drafts.map((draft) => ({
          ...draft,
          hidden: draft.category === "met",
        })),
      ),
    );
    const sent = PUT.mock.calls[1]![1].body as { stages: RushStage[] };
    expect(sent.stages).toContainEqual(
      expect.objectContaining({ id: "new met", hidden: true }),
    );
    expect(sent.stages.every(({ id }) => id)).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  });
});

/**
 * The marks: each sends its own route, shows on the board before the answer
 * as the API will leave it, and is put back when it is refused.
 */
describe("useRushMark", () => {
  const STAGES = [
    rushStageFixture("new", "New", "new", 0),
    rushStageFixture("bid_ready", "Bid ready", "bid_ready", 1),
    rushStageFixture("s_old", "Old", "closed", 2, { hidden: true }),
    rushStageFixture("closed", "Closed", "closed", 3),
  ];
  const GIVEN = {
    stage: "bid_ready",
    bid_state: "extended",
    bid_extended_at: "2026-11-20T12:00:00.000Z",
    bid_extended_by_name: "Adrian Soto",
  } satisfies Partial<RushPipelineCandidate>;

  function setup(over: Partial<RushPipelineCandidate>, answer: unknown = {}) {
    const read = rushPipelineFixture({
      stages: STAGES,
      candidates: [rushCandidateFixture({ id: "cand-1", ...over })],
    });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(rushPipelineKeys.pipeline(CHAPTER), read);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const send = vi.fn(async () => answer);
    const client = { POST: send, DELETE: send, GET: vi.fn() };
    const POST = vi.spyOn(client, "POST");
    const DELETE = vi.spyOn(client, "DELETE");
    const wrapper = createHookWrapper({
      client,
      queryClient,
      chapterId: CHAPTER,
    });
    const shown = () =>
      queryClient.getQueryData<RushPipeline>(
        rushPipelineKeys.pipeline(CHAPTER),
      )!.candidates[0]!;
    return { wrapper, shown, invalidate, POST, DELETE, read };
  }

  async function marked(mark: RushMark, over: Partial<RushPipelineCandidate>) {
    const { wrapper, shown, ...rest } = setup(over);
    const { result } = renderHook(() => useRushMark(mark), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        candidateId: "cand-1",
        byName: "Cole Hartman",
      });
    });
    return { after: shown(), ...rest };
  }

  const PARAMS = { params: { path: { id: "cand-1" } } };

  it("marks a bid given, bringing a closed prospect back to Bid ready", async () => {
    const { after, POST } = await marked("bidGiven", {
      stage: "closed",
      closed_reason: "not_interested",
      bid_state: "declined",
      bid_answered_at: "2026-11-20T12:00:00.000Z",
      bid_answered_via: "member",
    });
    expect(POST).toHaveBeenCalledWith("/v1/rush/candidates/{id}/bid", PARAMS);
    expect(after).toMatchObject({
      stage: "bid_ready",
      closed_reason: null,
      bid_state: "extended",
      bid_extended_at: expect.any(String),
      bid_extended_by_name: "Cole Hartman",
      bid_answered_at: null,
      bid_answered_via: null,
    });
  });

  it("leaves an open prospect in their stage when a bid is given", async () => {
    const { after } = await marked("bidGiven", { stage: "new" });
    expect(after).toMatchObject({ stage: "new", bid_state: "extended" });
  });

  it("undoes a bid given", async () => {
    const { after, DELETE } = await marked("bidNotGiven", GIVEN);
    expect(DELETE).toHaveBeenCalledWith("/v1/rush/candidates/{id}/bid", PARAMS);
    expect(after).toMatchObject({
      stage: "bid_ready",
      bid_state: "none",
      bid_extended_at: null,
      bid_extended_by_name: null,
    });
  });

  it("closes someone who said no in the first visible Closed stage, follow-up cleared", async () => {
    const { after, POST } = await marked("saidNo", {
      ...GIVEN,
      follow_up_on: "2026-11-25",
    });
    expect(POST).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/bid/decline",
      PARAMS,
    );
    expect(after).toMatchObject({
      stage: "closed",
      closed_reason: "not_interested",
      bid_state: "declined",
      bid_extended_at: GIVEN.bid_extended_at,
      bid_answered_by_name: "Cole Hartman",
      follow_up_on: null,
    });
  });

  it("takes back a no: the bid as it was given, and open again", async () => {
    const { after, DELETE } = await marked("notSaidNo", {
      ...GIVEN,
      stage: "closed",
      closed_reason: "not_interested",
      bid_state: "declined",
      bid_answered_at: "2026-11-21T12:00:00.000Z",
      bid_answered_by_name: "Cole Hartman",
      bid_answered_via: "member",
    });
    expect(DELETE).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/bid/decline",
      PARAMS,
    );
    expect(after).toMatchObject({
      ...GIVEN,
      closed_reason: null,
      bid_answered_at: null,
      bid_answered_by_name: null,
      bid_answered_via: null,
    });
  });

  it("marks someone joined where they are, and undoes it back to the bid", async () => {
    const joined = await marked("joined", GIVEN);
    expect(joined.POST).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/joined",
      PARAMS,
    );
    expect(joined.after).toMatchObject({
      stage: "bid_ready",
      bid_state: "accepted",
      bid_answered_via: "member",
      bid_answered_by_name: "Cole Hartman",
    });
    const undone = await marked("notJoined", joined.after);
    expect(undone.DELETE).toHaveBeenCalledWith(
      "/v1/rush/candidates/{id}/joined",
      PARAMS,
    );
    expect(undone.after).toMatchObject({
      bid_state: "extended",
      bid_answered_at: null,
      bid_answered_by_name: null,
    });
  });

  it("undoes a join with no bid given back to no bid", async () => {
    const { after } = await marked("notJoined", { bid_state: "accepted" });
    expect(after.bid_state).toBe("none");
  });

  it("reads the pipeline and the chat card's prospect again", async () => {
    const { invalidate } = await marked("joined", GIVEN);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: rushPipelineKeys.pipeline(CHAPTER),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: rushKeys.detail(CHAPTER, "cand-1"),
    });
  });

  it("puts the prospect back and throws the API's refusal", async () => {
    const error = { statusCode: 409, message: "They already said no." };
    const { wrapper, shown, read } = setup(GIVEN, { error });
    const { result } = renderHook(() => useRushMark("joined"), { wrapper });
    await act(async () => {
      await expect(
        result.current.mutateAsync({ candidateId: "cand-1" }),
      ).rejects.toBe(error);
    });
    expect(shown()).toEqual(read.candidates[0]);
  });
});
