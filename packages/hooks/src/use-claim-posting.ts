"use client";

import { claimProblem, TASK_VIEW_WORDS } from "./calendar-task-view";
import { claimedTaskId } from "./open-task-lines";
import type { Tell } from "./use-failure-line";
import { useClaimOpenTask } from "./use-open-tasks";

/**
 * Claim on a posting up for grabs, from its row in the Tasks view
 * (`useTaskRowClaim`) and from its own page (`usePostingMoves`): says it is
 * claimed and hands over the task it became, or says why it wasn't.
 * `openTask` gets `null` when the answer names no task.
 */
export function useClaimPosting({
  say,
  openTask,
}: {
  say: Tell;
  openTask: (taskId: string | null) => void;
}) {
  const claim = useClaimOpenTask();
  return {
    claim: (openTaskId: string) =>
      claim.mutate(openTaskId, {
        onSuccess: (data) => {
          say(TASK_VIEW_WORDS.claimed);
          openTask(claimedTaskId(data));
        },
        onError: (error) => say(claimProblem(error), "failed"),
      }),
    claiming: claim.isPending,
  };
}
