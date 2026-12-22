import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  CHANNELS_HOME_WORDS,
  REMINDER_WORDS,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { useNeedsYouWrites } from "./needs-you-writes";
import { createHookWrapper } from "./test-utils";
import type { Notice } from "./use-failure-line";
import { reminderSetDescription } from "./use-message-reminders";

function setup(answer: { error?: unknown } = {}) {
  const put = vi.fn().mockResolvedValue(answer);
  const remove = vi.fn().mockResolvedValue(answer);
  const said: Notice[] = [];
  const notify = (notice: Notice) => void said.push(notice);
  const { result } = renderHook(() => useNeedsYouWrites(notify), {
    wrapper: createHookWrapper({
      client: { PUT: put, DELETE: remove },
      chapterId: "chapter-1",
    }),
  });
  return { writes: () => result.current, put, remove, said };
}

const poll = { kind: "poll", messageId: "formal" } as const;

describe("useNeedsYouWrites (#8301)", () => {
  it("says a card is hidden, and brings it back once from Undo", async () => {
    const { writes, put, remove, said } = setup();
    act(() => writes().hide(poll));
    await waitFor(() => expect(said).toHaveLength(1));
    expect(put).toHaveBeenCalledOnce();
    expect(said[0]).toMatchObject({
      line: CHANNELS_HOME_WORDS.hidden,
      action: { label: TOAST_UNDO_WORD },
    });
    act(() => {
      said[0]!.action!.onAction();
      said[0]!.action!.onAction();
    });
    await waitFor(() => expect(remove).toHaveBeenCalled());
    expect(remove).toHaveBeenCalledOnce();
  });

  it("gives each of two cards hidden at once its own Undo", async () => {
    const { writes, remove, said } = setup();
    act(() => {
      writes().hide(poll);
      writes().hide({ kind: "form", messageId: "shirts" });
    });
    await waitFor(() => expect(said).toHaveLength(2));
    act(() => said[0]!.action!.onAction());
    await waitFor(() => expect(remove).toHaveBeenCalledOnce());
    expect(remove.mock.calls[0]?.[1]).toEqual({
      params: { query: { kind: "poll", item_id: "formal" } },
    });
  });

  it("says so when a hide or a clear couldn't be saved", async () => {
    const error = new Error("down");
    const { writes, said } = setup({ error });
    act(() => writes().hide(poll));
    await waitFor(() => expect(said).toHaveLength(1));
    act(() => writes().clear("contract"));
    await waitFor(() => expect(said).toHaveLength(2));
    const line = failureLine(error, CHANNELS_HOME_WORDS.failed);
    expect(said).toEqual([
      { line, failed: true },
      { line, failed: true },
    ]);
  });

  it("says when a reminder will come, or why it couldn't be set", async () => {
    const at = new Date(2026, 11, 22, 9);
    const set = setup();
    act(() => set.writes().remind("contract", at));
    await waitFor(() =>
      expect(set.said).toEqual([
        { line: reminderSetDescription(at) },
      ]),
    );
    const error = new Error("down");
    const refused = setup({ error });
    act(() => refused.writes().remind("contract", at));
    await waitFor(() =>
      expect(refused.said).toEqual([
        { line: failureLine(error, REMINDER_WORDS.failed), failed: true },
      ]),
    );
  });
});
