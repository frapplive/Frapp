"use client";

import { useMemo, useState } from "react";
import {
  draftNeedsCopy,
  useBackworkDrafts,
  useDeleteBackworkDraft,
  usePublishBackworkDrafts,
  useUpdateBackworkDrafts,
  type BackworkDraft,
  type BackworkDraftFields,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { errorToast, toast } from "@repo/ui/web/toast";
import { toastLine } from "@repo/validation";
import { chunkIds, draftLabel } from "./drafts";
import { useDraftAutofill } from "./use-draft-autofill";

/**
 * A bulk upload's drafts (#5208), as both trees review them: the list, the
 * upload AI filling each redacted one (#5233), a selection, saving a field
 * on one draft or across the selection, publishing the selection (or every
 * draft whose pages are checked), deleting one, and which one's pages are
 * open for checking (#5252). Today's table and the new look's rows (3C13,
 * #7305) draw it (`spec/behavior/backwork.md` § Drafts and the Review
 * Table).
 *
 * `allowed` is whether a paid write may be made now; the AI fill waits
 * while it isn't.
 */
export function useDraftsReview(allowed: boolean) {
  const draftsQuery = useBackworkDrafts();
  const update = useUpdateBackworkDrafts();
  const publish = usePublishBackworkDrafts();
  const remove = useDeleteBackworkDraft();
  const drafts = useMemo(() => draftsQuery.data ?? [], [draftsQuery.data]);
  // The upload AI fills each new draft's empty fields from its redacted
  // pages (#5233); the member checks them here before publishing.
  const autofill = useDraftAutofill(drafts, allowed);

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [failures, setFailures] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  const [publishing, setPublishing] = useState(false);
  // A column set across the selection writes row by row, and publishing reads
  // each row once, so cell edits wait while either runs: an edit made mid-way
  // would be overwritten by the older copy the bulk write is holding.
  const [bulkSaving, setBulkSaving] = useState(false);
  const busy = publishing || bulkSaving;
  // The draft whose pages are open for checking (#5252), by id so the dialog
  // follows the cached row.
  const [checkingId, setCheckingId] = useState<string | null>(null);

  // Selection only ever holds drafts that are still here.
  const liveSelected = useMemo(
    () =>
      drafts.filter((draft) => selected.has(draft.id)).map((draft) => draft.id),
    [drafts, selected],
  );

  const allSelected =
    drafts.length > 0 && liveSelected.length === drafts.length;
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(drafts.map((d) => d.id)));
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Saves a change; false when it didn't stick, so the cell can go back. */
  async function save(
    ids: string[],
    fields: BackworkDraftFields,
  ): Promise<boolean> {
    const bulk = ids.length > 1;
    if (bulk) setBulkSaving(true);
    try {
      for (const chunk of chunkIds(ids)) {
        await update.mutateAsync({ ids: chunk, fields });
      }
      // A fixed row no longer shows the reason its last publish was refused.
      setFailures((current) => {
        if (!ids.some((id) => current.has(id))) return current;
        const next = new Map(current);
        for (const id of ids) next.delete(id);
        return next;
      });
      return true;
    } catch (error) {
      errorToast({
        line: toastLine(
          "Couldn't save that change",
          errorCopy(error, "Nothing changed."),
        ),
        track: "Couldn't save that change",
      });
      return false;
    } finally {
      if (bulk) setBulkSaving(false);
    }
  }

  async function publishIds(ids: string[]) {
    if (ids.length === 0 || publishing) return;
    setPublishing(true);
    let filed = 0;
    const failed = new Map<string, string>();
    const answered = new Set<string>();
    try {
      for (const chunk of chunkIds(ids)) {
        const result = await publish.mutateAsync(chunk);
        filed += result.published.length;
        for (const failure of result.failed)
          failed.set(failure.id, failure.message);
        for (const id of chunk) answered.add(id);
      }
    } catch {
      // Only the chunks that never got an answer; earlier ones already did.
      for (const id of ids) {
        if (!answered.has(id)) failed.set(id, "Couldn't publish this one.");
      }
    } finally {
      setPublishing(false);
    }
    setFailures(failed);
    setSelected(new Set([...failed.keys()]));
    const kept =
      failed.size > 0
        ? `${failed.size} stayed ${failed.size === 1 ? "a draft" : "drafts"}. The reason is on each row.`
        : undefined;
    if (filed > 0) {
      toast({
        line: toastLine(
          `Published ${filed} ${filed === 1 ? "file" : "files"} to Backwork`,
          kept,
        ),
        track: "backwork: drafts published",
      });
    } else {
      errorToast({
        line: toastLine("Nothing was published", kept),
        track: "Nothing was published",
      });
    }
  }

  async function deleteDraft(draft: BackworkDraft) {
    try {
      await remove.mutateAsync(draft.id);
    } catch {
      errorToast({
        line: `Couldn't delete ${draftLabel(draft)}. Nothing changed.`,
        track: "backwork: draft not deleted",
      });
    }
  }

  // A draft saved without anyone looking at its pages waits for its check
  // (#5252), so publishing leaves it out rather than sending it to be refused.
  const unchecked = drafts.filter(
    (draft) => draft.draft_fields?.pages_unchecked,
  );
  // So does one uploaded as it is with no copy picked (#7835): a blank copy
  // could be an unmarked Student copy.
  const held = new Set(
    drafts
      .filter(
        (draft) => draft.draft_fields?.pages_unchecked || draftNeedsCopy(draft),
      )
      .map((draft) => draft.id),
  );
  const publishTargets = (
    liveSelected.length > 0 ? liveSelected : drafts.map((d) => d.id)
  ).filter((id) => !held.has(id));
  const checking = drafts.find((draft) => draft.id === checkingId) ?? null;

  return {
    draftsQuery,
    drafts,
    autofill,
    remove,
    selected,
    setSelected,
    liveSelected,
    allSelected,
    toggleAll,
    toggle,
    failures,
    publishing,
    busy,
    setCheckingId,
    checking,
    save,
    publishIds,
    deleteDraft,
    unchecked,
    publishTargets,
  };
}
