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
    sayLateFailuresWith({ errorToast, dismissToast: vi.fn(() => true) });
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
    const settle = vi.fn();
    const { result, unmount } = renderHook(() =>
      useCreateDraft<{ title: string }>(
        { viewerId: "u1", channelId: "c1", onDone, settle },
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
    // What the post means runs all the same; what the window does doesn't.
    expect(settle).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("take a late refusal down for the form that holds it, and no other", async () => {
    const dismissToast = vi.fn(() => true);
    sayLateFailuresWith({ errorToast: vi.fn(() => 7), dismissToast });
    const open = (channelId: string) =>
      renderHook(() =>
        useCreateDraft<{ title: string }>(
          { viewerId: "u1", channelId, onDone: vi.fn() },
          "task",
          () => ({ title: "" }),
        ),
      );
    const refused = async () => ({ line: "Couldn't post", retry: true });
    const first = open("c1");
    act(() => first.result.current.update({ title: "Chairs" }));
    act(() => void first.result.current.send(refused));
    first.unmount();
    await act(async () => undefined);

    const other = open("c2");
    act(() => other.result.current.update({ title: "Tables" }));
    act(() => void other.result.current.send(async () => null));
    await act(async () => undefined);
    expect(dismissToast).not.toHaveBeenCalled();

    expect(open("c1").result.current.draft.title).toBe("Chairs");
    expect(dismissToast).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("keep what part of a refused post went, in the words that come back", async () => {
    type Draft = { items: string[]; sent?: string[] };
    const { result } = renderHook(() =>
      useCreateDraft<Draft>(
        { viewerId: "u1", channelId: "c1", onDone: vi.fn() },
        "task",
        () => ({ items: ["Budget", "Formal"] }),
      ),
    );
    await act(() =>
      result.current.send(async () => ({
        line: "Couldn't add",
        retry: true,
        mark: (held) => ({ ...held, sent: ["Budget"] }),
      })),
    );
    const marked = { items: ["Budget", "Formal"], sent: ["Budget"] };
    expect(result.current.draft).toEqual(marked);
    expect(keptCreateDraft("u1", "c1", "task")).toEqual(marked);
  });
});
