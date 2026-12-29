"use client";

import { useMemo, useState } from "react";
import {
  ASK_THREADS_COPY,
  ASK_THREADS_SEARCH_FROM,
  filterAskHistory,
} from "@repo/validation";
import type { AskThreadRow } from "./ask-thread-store";
import { useAskThreadRows } from "./ask-threads";
import { failureLine } from "./error-copy";
import {
  groupAskHistory,
  useDeleteAskConversation,
  useRenameAskConversation,
} from "./use-ask-history";
import type { FailureToasts } from "./use-failure-line";
import { oneSpaced } from "./use-typed-school";

/**
 * All threads (#7369, #8548), worked out once for web's pane
 * (`apps/web/frapp/ask/ask-threads-pane.tsx`) and the phone's screen
 * (`apps/mobile/frapp/ask/ask-threads-screen.tsx`): the member's threads by
 * day, the search past {@link ASK_THREADS_SEARCH_FROM}, what stands in the
 * list's place, and each row's Rename and Delete. Each app draws it, and
 * says where opening one leads.
 */
export function useAllAskThreads({
  enabled,
  errorToast,
  onDeleted,
}: {
  /** Whether this member has Frapp Intelligence, as `useAskThreadRows` takes it. */
  enabled: boolean;
  /** The app's own error toast. */
  errorToast: FailureToasts["errorToast"];
  /** A thread was deleted, by its key. */
  onDeleted?: (key: string) => void;
}) {
  const list = useAskThreadRows({ enabled });
  const renames = useRenameAskConversation();
  const deletes = useDeleteAskConversation();
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<AskThreadRow | null>(null);
  const [deleting, setDeleting] = useState<AskThreadRow | null>(null);

  const { rows } = list;
  const searching = rows.length > ASK_THREADS_SEARCH_FROM;
  const days = useMemo(
    () => groupAskHistory(filterAskHistory(rows, searching ? query : "")),
    [rows, searching, query],
  );
  // Trying again a list that was never read clears its error until it answers,
  // so it is kept: the card stays up meanwhile, and nothing under it moves.
  const [lastError, setLastError] = useState(list.error);
  if (list.error && list.error !== lastError) setLastError(list.error);
  const error =
    list.error ??
    (list.isPending && list.reads === "missing" ? lastError : null);
  const failed = Boolean(error);
  const shows: "threads" | "loading" | "empty" | null =
    rows.length > 0
      ? "threads"
      : failed
        ? null
        : list.isPending
          ? "loading"
          : "empty";

  const saveName = async (
    row: AskThreadRow,
    typed: string,
    done?: () => void,
  ) => {
    const title = oneSpaced(typed);
    if (!row.conversationId || !title) return;
    if (title !== row.title) {
      // Its promise, so that of two renamed at once each says it failed.
      try {
        await renames.mutateAsync({ id: row.conversationId, title });
      } catch (error) {
        errorToast({
          line: failureLine(error, ASK_THREADS_COPY.renameFailed),
          track: "ask-threads: rename failed",
        });
        return;
      }
    }
    done?.();
  };

  const confirmDelete = () => {
    if (!deleting?.conversationId) return;
    const { key, conversationId } = deleting;
    deletes.mutate(conversationId, {
      onSuccess: () => {
        setDeleting(null);
        onDeleted?.(key);
      },
      onError: (error) =>
        errorToast({
          line: failureLine(error, ASK_THREADS_COPY.deleteFailed),
          track: "ask-threads: delete failed",
        }),
    });
  };

  return {
    /** What stands in the list's place; `null` when only `failed` does. */
    shows,
    /** The list couldn't be read, said over the threads there are. */
    failed: failed
      ? {
          title: ASK_THREADS_COPY.loadFailed,
          error,
          onRetry: list.refetch,
          retrying: list.isFetching,
        }
      : null,
    /** The threads to draw, under each day they were last asked in. */
    days,
    /** The search field, or `null` while there are too few to need one. */
    search: searching
      ? {
          value: query,
          onChange: setQuery,
          placeholder: ASK_THREADS_COPY.search,
        }
      : null,
    /** What was typed matches no thread. */
    nothingFound:
      rows.length > 0 && days.length === 0
        ? { query, onClear: () => setQuery("") }
        : null,
    /**
     * A row's menu. The server renames and deletes, so a thread it hasn't
     * kept has neither.
     */
    menuFor: (row: AskThreadRow) =>
      row.conversationId === null
        ? []
        : [
            {
              label: ASK_THREADS_COPY.rename,
              icon: "edit" as const,
              onSelect: () => setRenaming(row),
            },
            {
              label: ASK_THREADS_COPY.delete,
              icon: "delete" as const,
              danger: true,
              onSelect: () => setDeleting(row),
            },
          ],
    rename: {
      /** The thread being renamed, or `null`. */
      row: renaming,
      /** A name is on its way: the phone's dialog can't be left until it lands. */
      pending: renames.isPending,
      close: () => setRenaming(null),
      /**
       * Saves what was typed as `row`'s name, then runs `done`. A blank name
       * saves nothing; the name it already has is done at once. One that
       * fails says why, and is not done.
       */
      save: (row: AskThreadRow, typed: string, done?: () => void) =>
        void saveName(row, typed, done),
    },
    remove: {
      /** The thread asked about, or `null`. */
      row: deleting,
      /** It is on its way out: the question can't be left until it is gone. */
      pending: deletes.isPending,
      close: () => setDeleting(null),
      /** Deletes it. One that fails says why, and is still asked about. */
      confirm: confirmDelete,
    },
  };
}
