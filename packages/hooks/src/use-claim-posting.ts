"use client";

import { useEffect, useRef } from "react";
import { claimProblem, TASK_VIEW_WORDS } from "./calendar-task-view";
import { claimedTaskId } from "./open-task-lines";
import type { Tell } from "./use-failure-line";
import { useClaimOpenTask } from "./use-open-tasks";

/**
 * Claim on a posting up for grabs, from the Tasks view (`useTaskRowClaim`)
 * and from its own page (`usePostingMoves`): says it is claimed and hands
 * over the task it became, or says why it wasn't. `openTask` gets `null`
 * when the answer names no task.
 *
 * The posting leaves the list as Claim is pressed and its row goes with it,
 * so this belongs to the view that holds the rows, never to a row (#8790).
 * The answer is always said; the task opens only while that view is still
 * showing (`here` on the phone, where a view stays mounted under others): a
 * claim answering after the member moved on leaves what they opened alone.
 */
export function useClaimPosting({
  say,
  openTask,
  here = true,
}: {
  say: Tell;
  openTask: (taskId: string | null) => void;
  /** Whether the view is the one in front (the phone's `useInFront`). */
  here?: boolean;
}) {
  const claim = useClaimOpenTask();
  const showing = useRef(here);
  useEffect(() => {
    showing.current = here;
    return () => {
      showing.current = false;
    };
  }, [here]);
  return {
    claim: async (openTaskId: string) => {
      let claimed: unknown;
      try {
        claimed = await claim.mutateAsync(openTaskId);
      } catch (error) {
        say(claimProblem(error), "failed");
        return;
      }
      say(TASK_VIEW_WORDS.claimed);
      if (showing.current) openTask(claimedTaskId(claimed));
    },
    claiming: claim.isPending,
    /** The posting being claimed, for the row whose button is waiting. */
    claimingId: claim.isPending ? (claim.variables ?? null) : null,
  };
}
