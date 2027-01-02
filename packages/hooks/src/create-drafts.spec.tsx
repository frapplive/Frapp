// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  forgetCreateDrafts,
  keepCreateDraft,
  keptCreateDraft,
  useCreateDraft,
  useKeptCreateKinds,
} from "./create-drafts";
import { dropAllKeptDrafts } from "./kept-drafts";
import { sayLateFailuresWith } from "./use-failure-line";

afterEach(() => {
  forgetCreateDrafts();
  sayLateFailuresWith(null);
});

describe("the chat plus's create drafts (#7092)", () => {
  it("go with every other kept draft at sign-out, and their Draft marks with them", () => {
    keepCreateDraft("u1", "c1", "poll", { question: "Rides?" });
    const { result } = renderHook(() => useKeptCreateKinds("u1", "c1"));
    expect([...result.current]).toEqual(["poll"]);

    act(() => dropAllKeptDrafts());

    expect(keptCreateDraft("u1", "c1", "poll")).toBeUndefined();
    expect(result.current.size).toBe(0);
  });

  it("keep one member's draft from another's", () => {
    keepCreateDraft("u1", "c1", "task", { title: "Chairs" });
    expect(keptCreateDraft("u2", "c1", "task")).toBeUndefined();
    expect(keptCreateDraft("u1", "c1", "task")).toEqual({ title: "Chairs" });
  });

  it("say a post refused after the form has gone, keep its words, and post them on Try again", async () => {
    const errorToast = vi.fn<
      (said: { line: string; retry?: () => void }) => number
    >(() => 1);
    sayLateFailuresWith({ errorToast, clearFailure: vi.fn() });
    const answers: ((
      refused: { line: string; retry: boolean } | null,
    ) => void)[] = [];
    const run = vi.fn(
      () =>
        new Promise<{ line: string; retry: boolean } | null>((resolve) =>
          answers.push(resolve),
        ),
    );
    const onDone = vi.fn();
    const { result, unmount } = renderHook(() =>
      useCreateDraft<{ title: string }>(
        { viewerId: "u1", channelId: "c1", onDone },
        "task",
        () => ({ title: "" }),
      ),
    );
    act(() => result.current.update({ title: "Chairs" }));
    expect(result.current.changed).toBe(true);
    act(() => void result.current.send(run));
    // What is on its way is nothing to discard.
    expect(result.current.changed).toBe(false);
    unmount();
    await act(async () => answers[0]!({ line: "Couldn't post", retry: true }));
    expect(keptCreateDraft("u1", "c1", "task")).toEqual({ title: "Chairs" });
    expect(errorToast).toHaveBeenCalledOnce();
    await act(async () => errorToast.mock.calls[0]![0].retry!());
    expect(run).toHaveBeenCalledTimes(2);
    await act(async () => answers[1]!(null));
    expect(keptCreateDraft("u1", "c1", "task")).toBeUndefined();
    expect(onDone).not.toHaveBeenCalled();
  });
});
