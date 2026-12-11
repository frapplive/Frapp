/** @vitest-environment jsdom */
import type { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  useAssignPledgeClasses,
  useCreatePledgeClass,
  useDeletePledgeClass,
  useRenamePledgeClass,
  usePledgeClasses,
  useReorderPledgeClasses,
  useSetFraternalOrder,
} from "./use-pledge-classes";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const CHAPTER = "chapter-1";
const answered = (data: unknown) => ({ data, error: undefined });
const refused = (statusCode: number) => ({
  data: undefined,
  error: { statusCode },
});

describe("pledge class hooks", () => {
  let queryClient: QueryClient;
  let invalidate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    invalidate = vi.spyOn(queryClient, "invalidateQueries");
  });

  const wrapperFor = (client: unknown) => {
    return createHookWrapper({
      client,
      queryClient,
      chapterId: CHAPTER,
      displayName: "PledgeClassHookWrapper",
    });
  };

  it("reads the chapter's classes in the order the API serves them", async () => {
    const classes = [
      { id: "b", name: "Beta", position: 0 },
      { id: "a", name: "Alpha", position: 1 },
    ];
    const client = { GET: vi.fn().mockResolvedValue(answered(classes)) };
    const { result } = renderHook(() => usePledgeClasses(), {
      wrapper: wrapperFor(client),
    });
    await waitFor(() => expect(result.current.data).toEqual(classes));
    expect(client.GET).toHaveBeenCalledWith("/v1/pledge-classes", {
      signal: expect.any(AbortSignal),
    });
  });

  it("re-reads the list after a refused reorder, so a stale editor catches up", async () => {
    const client = { PUT: vi.fn().mockResolvedValue(refused(409)) };
    const { result } = renderHook(() => useReorderPledgeClasses(), {
      wrapper: wrapperFor(client),
    });
    await act(async () => {
      await expect(result.current.mutateAsync(["a", "b"])).rejects.toEqual({
        statusCode: 409,
      });
    });
    expect(client.PUT).toHaveBeenCalledWith("/v1/pledge-classes/order", {
      body: { ids: ["a", "b"] },
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["pledge-classes", CHAPTER],
    });
  });

  // #6529: a drop is drawn at once, and a refusal puts the list back.
  it("draws a drop at once and puts the members back when it is refused", async () => {
    const before = [
      { id: "m1", pledge_class_id: "a", fraternal_position: 1 },
      { id: "m2", pledge_class_id: "a", fraternal_position: 2 },
    ];
    queryClient.setQueryData(["members", CHAPTER], before);
    let answer: (value: unknown) => void = () => {};
    const client = {
      PUT: vi.fn(
        () => new Promise((resolve) => (answer = resolve)),
      ),
    };
    const { result } = renderHook(() => useSetFraternalOrder(), {
      wrapper: wrapperFor(client),
    });
    let saving: Promise<unknown> = Promise.resolve();
    act(() => {
      saving = result.current
        .mutateAsync({
          classes: [{ id: "a", member_ids: ["m2", "m1"] }],
          places: new Map([
            ["m2", { pledge_class_id: "a", fraternal_position: 1 }],
            ["m1", { pledge_class_id: "a", fraternal_position: 2 }],
          ]),
        })
        .catch(() => undefined);
    });
    await waitFor(() =>
      expect(
        queryClient.getQueryData<typeof before>(["members", CHAPTER])?.[1]
          ?.fraternal_position,
      ).toBe(1),
    );
    expect(client.PUT).toHaveBeenCalledWith(
      "/v1/pledge-classes/members-order",
      { body: { classes: [{ id: "a", member_ids: ["m2", "m1"] }] } },
    );
    await act(async () => {
      answer(refused(409));
      await saving;
    });
    expect(queryClient.getQueryData(["members", CHAPTER])).toEqual(before);
  });

  it("refreshes the member reads after an assignment", async () => {
    const assignments = [
      { member_id: "m1", pledge_class_id: "a", order_number: 1 },
    ];
    const client = { PUT: vi.fn().mockResolvedValue(answered(assignments)) };
    const { result } = renderHook(() => useAssignPledgeClasses(), {
      wrapper: wrapperFor(client),
    });
    await act(async () => {
      await result.current.mutateAsync(assignments);
    });
    expect(client.PUT).toHaveBeenCalledWith("/v1/pledge-classes/assignments", {
      body: { assignments },
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["members", CHAPTER] });
    // The Alumni tab's rows carry the same two fields.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["alumni", CHAPTER] });
  });

  it("re-reads the list after adding a class, before the save settles", async () => {
    const client = { POST: vi.fn().mockResolvedValue(answered({ id: "g" })) };
    const { result } = renderHook(() => useCreatePledgeClass(), {
      wrapper: wrapperFor(client),
    });
    await act(async () => {
      await result.current.mutateAsync("Gamma");
    });
    expect(client.POST).toHaveBeenCalledWith("/v1/pledge-classes", {
      body: { name: "Gamma" },
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["pledge-classes", CHAPTER],
    });
  });

  it("re-reads the list after a rename", async () => {
    const client = { PATCH: vi.fn().mockResolvedValue(answered({ id: "a" })) };
    const { result } = renderHook(() => useRenamePledgeClass(), {
      wrapper: wrapperFor(client),
    });
    await act(async () => {
      await result.current.mutateAsync({ id: "a", name: "Alpha 2019" });
    });
    expect(client.PATCH).toHaveBeenCalledWith("/v1/pledge-classes/{id}", {
      params: { path: { id: "a" } },
      body: { name: "Alpha 2019" },
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["pledge-classes", CHAPTER],
    });
  });

  it("refreshes both the list and the members after a delete", async () => {
    const client = { DELETE: vi.fn().mockResolvedValue(answered(undefined)) };
    const { result } = renderHook(() => useDeletePledgeClass(), {
      wrapper: wrapperFor(client),
    });
    await act(async () => {
      await result.current.mutateAsync("a");
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["pledge-classes", CHAPTER],
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["members", CHAPTER] });
  });
});
