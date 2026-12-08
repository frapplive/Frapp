import { useCallback } from "react";
import { Alert } from "react-native";
import {
  useAssignOpenTask,
  useDeleteOpenTask,
  useUpdateOpenTask,
  type OpenTask,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { TASK_AUDIENCE_COPY, type OpenTaskWhoEdit } from "@repo/validation";
import { claimLost } from "@repo/hooks/open-task-lines";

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
  /** Handed to `userId`: now their task. */
  onAssigned: (posting: OpenTask, userId: string) => void;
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
 * An officer's moves on a task up for grabs (#6302), shared by its own
 * screen (`open-task-screen.tsx`) and Activity's card's long press
 * (`up-for-grabs.tsx`), which differ only in what they show after: hand it
 * to one member, change who may claim it (or hand it over, when one person
 * is picked), and take it down, asked first. A claim that got there first
 * says "Someone already claimed this" on every one.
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
        { onSuccess: () => onAssigned(posting, userId), onError: failed },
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

  const confirmDelete = useCallback(
    (posting: OpenTask) =>
      Alert.alert(
        `Delete “${posting.title}”?`,
        `It comes off ${TASK_AUDIENCE_COPY.upForGrabs} for everyone.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: () =>
              deleteOpen.mutate(posting.id, {
                onSuccess: () => onDeleted(posting),
                onError: failed,
              }),
          },
        ],
      ),
    [deleteOpen, failed, onDeleted],
  );

  return {
    assign,
    changeWho,
    confirmDelete,
    busy: assignOpen.isPending || updateOpen.isPending || deleteOpen.isPending,
  };
}
