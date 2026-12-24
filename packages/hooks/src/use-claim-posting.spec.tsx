/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TASK_VIEW_WORDS } from "./calendar-task-view";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { useClaimPosting } from "./use-claim-posting";
import { openTaskKeys, type OpenTask } from "./use-open-tasks";

const CHAPTER = "chapter-1";
const LIST = openTaskKeys.list(CHAPTER);

/**
 * With the real mutation, which takes the posting off the list as Claim is
 * pressed and its row with it (#8790).
 */
async function pressed() {
  let settle: (value: { data: unknown; error: unknown }) => void = () => {};
  const post = vi.fn(
    () =>
      new Promise<{ data: unknown; error: unknown }>((resolve) => {
        settle = resolve;
      }),
  );
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(LIST, [{ id: "a" } as OpenTask]);
  const say = vi.fn();
  const openTask = vi.fn();
  const hook = renderHook(
    ({ here }: { here: boolean }) => useClaimPosting({ say, openTask, here }),
    {
      initialProps: { here: true },
      wrapper: createHookWrapper({
        client: { POST: post },
        queryClient,
        chapterId: CHAPTER,
        displayName: "ClaimPostingWrapper",
      }),
    },
  );
  act(() => void hook.result.current.claim("a"));
  await waitFor(() => expect(post).toHaveBeenCalledOnce());
  expect(queryClient.getQueryData(LIST)).toEqual([]);
  return {
    say,
    openTask,
    hook,
    answer: (value: { data: unknown; error: unknown }) =>
      act(async () => settle(value)),
  };
}
const CLAIMED = { data: { id: "task-1" }, error: null };

it("says it is claimed and opens the task once its row has left the list", async () => {
  const { say, openTask, hook, answer } = await pressed();
  expect(hook.result.current.claimingId).toBe("a");
  await answer(CLAIMED);
  await waitFor(() => expect(openTask).toHaveBeenCalledWith("task-1"));
  expect(say).toHaveBeenCalledWith(TASK_VIEW_WORDS.claimed);
});

it("says someone got there first", async () => {
  const { say, openTask, answer } = await pressed();
  await answer({ data: null, error: { status: 409 } });
  await waitFor(() =>
    expect(say).toHaveBeenCalledWith(TASK_VIEW_WORDS.claimLost, "failed"),
  );
  expect(openTask).not.toHaveBeenCalled();
});

it.each([
  ["left", (hook: { unmount: () => void }) => hook.unmount()],
  [
    "opened another screen over it",
    (hook: { rerender: (props: { here: boolean }) => void }) =>
      hook.rerender({ here: false }),
  ],
])("says it is claimed but moves nobody who has %s", async (_how, away) => {
  const { say, openTask, hook, answer } = await pressed();
  away(hook);
  await answer(CLAIMED);
  await waitFor(() =>
    expect(say).toHaveBeenCalledWith(TASK_VIEW_WORDS.claimed),
  );
  expect(openTask).not.toHaveBeenCalled();
});
