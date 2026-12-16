"use client";

import { useCallback } from "react";
import { TASK_AUDIENCE_COPY, type OpenTaskWhoEdit } from "@repo/validation";
import { errorCopy } from "./error-copy";
import { claimedTaskId, claimLost } from "./open-task-lines";
import {
  useAssignOpenTask,
  useDeleteOpenTask,
  useUpdateOpenTask,
  type OpenTask,
} from "./use-open-tasks";

const POSTING_FAILED = "That didn't go through. Try again.";

/**
 * What a failed move on a posting says: a claim that got there first by
 * name, anything else as the shared write failure.
 */
export function postingProblem(error: unknown): string {
  return claimLost(error)
    ? TASK_AUDIENCE_COPY.alreadyClaimed
    : errorCopy(error, POSTING_FAILED, { serverWritesForMembers: true });
}

/** What an officer's move on a posting said, for its surface to show. */
export interface OpenTaskOfficerSinks {
  /**
   * Handed to `userId`: now their task, `taskId` off the answer when it
   * carried one.
   */
  onAssigned: (
    posting: OpenTask,
    userId: string,
    taskId: string | null,
  ) => void;
  /** Who may claim it changed. */
  onScopeChanged: (posting: OpenTask) => void;
  /** Taken off Up for grabs. */
  onDeleted: (posting: OpenTask) => void;
  /** A line to say: a refusal, a lost race, a failure. */
  onProblem: (text: string) => void;
}

/** The line a scope change says, on the card and to a screen reader. */
export const WHO_CHANGED_LINE = `${TASK_AUDIENCE_COPY.whoCanClaim} changed.`;

/**
 * An officer's moves on a task up for grabs (#6302), shared by every
 * surface that manages one: the new look's posting page on web and the
 * phone (#7840), and today's phone screen and Activity card, which differ
 * only in what they show after. Hand it to one member, change who may claim
 * it (or hand it over, when one person is picked), and take it down; each
 * surface asks before the take-down in its own way. A claim that got there
 * first says "Someone already claimed this" on every one.
 */
export function useOpenTaskOfficer(sinks: OpenTaskOfficerSinks) {
  const assignOpen = useAssignOpenTask();
  const updateOpen = useUpdateOpenTask();
  const deleteOpen = useDeleteOpenTask();
  const { onAssigned, onScopeChanged, onDeleted, onProblem } = sinks;

  const failed = useCallback(
    (error: unknown) => onProblem(postingProblem(error)),
    [onProblem],
  );

  const assign = useCallback(
    (posting: OpenTask, userId: string) =>
      assignOpen.mutate(
        { id: posting.id, assigneeId: userId },
        {
          onSuccess: (data) => onAssigned(posting, userId, claimedTaskId(data)),
          onError: failed,
        },
      ),
    [assignOpen, failed, onAssigned],
  );

  const changeWho = useCallback(
    (posting: OpenTask, edit: OpenTaskWhoEdit) => {
      if (edit.kind === "assign") {
        assign(posting, edit.userId);
        return;
      }
      if (edit.kind === "each") {
        onProblem(TASK_AUDIENCE_COPY.postingTakesOne);
        return;
      }
      updateOpen.mutate(
        { id: posting.id, body: { claim_scope: edit.claimScope } },
        { onSuccess: () => onScopeChanged(posting), onError: failed },
      );
    },
    [assign, failed, onProblem, onScopeChanged, updateOpen],
  );

  /** Take it down, once the surface has asked. */
  const remove = useCallback(
    (posting: OpenTask) =>
      deleteOpen.mutate(posting.id, {
        onSuccess: () => onDeleted(posting),
        onError: failed,
      }),
    [deleteOpen, failed, onDeleted],
  );

  return {
    assign,
    changeWho,
    remove,
    busy: assignOpen.isPending || updateOpen.isPending || deleteOpen.isPending,
    removing: deleteOpen.isPending,
  };
}
