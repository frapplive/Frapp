"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  MAX_BACKWORK_DRAFT_BATCH,
  TOAST_UNDO_WORD,
  backworkAsksCopy,
} from "@repo/validation";
import type {
  BackworkBatch,
  BackworkFile,
  BackworkItem,
} from "./backwork-batch";
import {
  BACKWORK_DETAIL_WORDS,
  BACKWORK_SHARED_DETAILS,
  BACKWORK_UPLOAD_WORDS as W,
  backworkAgreed,
  backworkApart,
  backworkDetail,
  backworkDetailFields,
  backworkDetailOptions,
  backworkPublishUnmet,
  backworkShared,
  backworkUploadView,
  forAll,
  isGuess,
  type BackworkDetail,
} from "./backwork-upload";
import { BACKWORK_COPY_LABELS } from "./backwork-fields";
import { mayBrowseBackwork, useBackworkLibrary } from "./backwork-view";
import { canTryAgain, failureLine } from "./error-copy";
import { useBackworkDrafts, usePublishBackworkDrafts } from "./use-backwork";
import type { Notice } from "./use-failure-line";

/** One pill: what it shows, what it offers, and what a pick or a yes does. */
export type BackworkPill = {
  detail: BackworkDetail;
  value: string | null;
  onPick: (value: string) => void;
  /** Set while the value is a guess. */
  onAgree?: () => void;
} & ReturnType<typeof backworkDetailOptions>;

/** Which copy it is only matters for a kind that gets handed in. */
const mayHaveCopy = ({ fields }: Pick<BackworkItem, "fields">) =>
  !!fields.assignment_type && backworkAsksCopy(fields.assignment_type);

/**
 * Backwork's Upload page, as web and the phone both run it: the batch's files
 * as rows, what a pill sets and for which of them, and Publish. Each app draws
 * it and gives it a device (`BackworkBatch`).
 */
export function useBackworkUpload<F extends BackworkFile>({
  batch,
  access,
  tell,
  onSeeThem,
}: {
  batch: BackworkBatch<F>;
  /** Reads the library's classes and professors, to pick from. */
  access: Parameters<typeof mayBrowseBackwork>[0];
  tell: (notice: Notice) => void;
  /** Opens what was published: its class, when it is all one. */
  onSeeThem: (classKey: string | null) => void;
}) {
  const state = useSyncExternalStore(
    batch.subscribe,
    batch.getState,
    batch.getState,
  );
  const drafts = useBackworkDrafts();
  const { data } = drafts;
  const { putBack } = state;
  useEffect(() => {
    if (data) batch.adopt(data);
  }, [batch, data, putBack]);

  const view = useMemo(() => backworkUploadView(state), [state]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const selected = useMemo(
    () => view.order.filter((item) => picked.has(item.id)),
    [view, picked],
  );
  const pick = useCallback((ids: readonly string[], on: boolean) => {
    setPicked((before) => {
      const next = new Set(before);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const library = useBackworkLibrary(mayBrowseBackwork(access));
  const known = useMemo(
    () => ({
      class: [...new Set(library.rows?.flatMap((row) => row.course ?? []))],
      professor: library.professors.map(({ name }) => name),
    }),
    [library.rows, library.professors],
  );

  const says = (detail: BackworkDetail, value: string) =>
    detail === "copy"
      ? BACKWORK_COPY_LABELS[value as keyof typeof BACKWORK_COPY_LABELS]
      : value || BACKWORK_DETAIL_WORDS[detail].none!;
  const optionsFor = (
    detail: BackworkDetail,
    items: readonly BackworkItem<F>[],
    value: string | null,
  ) => {
    const list = backworkDetailOptions(detail, {
      items,
      known: detail === "class" || detail === "professor" ? known[detail] : [],
      now: new Date(),
    });
    // A pill shows only what it lists, and a row may ask for its run's class.
    if (value && !list.options.some((option) => option.value === value)) {
      list.options.unshift({ value, label: says(detail, value) });
    }
    return list;
  };
  const idsOf = (items: readonly BackworkItem<F>[]) =>
    items.map((item) => item.id);

  /** A pill over a run of files: what they share, set for all of them. */
  const groupPill = (
    items: readonly BackworkItem<F>[],
    detail: BackworkDetail,
  ): BackworkPill => {
    const shared = backworkShared(items, detail);
    const set = (value: string) => {
      const undo = batch.edit(idsOf(items), forAll(detail, value, shared));
      const now = new Set(idsOf(items));
      const holding = batch
        .getState()
        .items.filter(
          (item) =>
            now.has(item.id) &&
            (backworkDetail(item.fields, detail) ?? "").toLowerCase() ===
              value.toLowerCase(),
        ).length;
      tell({
        line: W.setForAll(says(detail, value), holding),
        action: { label: TOAST_UNDO_WORD, onAction: undo },
      });
    };
    return {
      detail,
      value: shared.value,
      ...optionsFor(detail, items, shared.value),
      onPick: set,
      onAgree:
        shared.value && shared.guess ? () => set(shared.value!) : undefined,
    };
  };

  /** A pill over the picked files: it sets every one of them. */
  const selectedPill = (detail: BackworkDetail): BackworkPill => {
    const shared = backworkShared(selected, detail);
    const value = shared.all ? shared.value : null;
    const set = (value: string) => {
      const fields = backworkDetailFields(detail, value);
      const undo = batch.edit(idsOf(selected), () => fields);
      tell({
        line: W.setFor(says(detail, value), selected.length),
        action: { label: TOAST_UNDO_WORD, onAction: undo },
      });
    };
    const guessed = selected.some((item) => isGuess(item, detail));
    return {
      detail,
      value,
      ...optionsFor(detail, selected, value),
      onPick: set,
      onAgree: value && guessed ? () => set(value) : undefined,
    };
  };

  /** A pill on one file. `value` is what its row asks, when it isn't its own. */
  const filePill = (
    item: BackworkItem<F>,
    detail: BackworkDetail,
    value = backworkDetail(item.fields, detail),
  ): BackworkPill => {
    const own = backworkDetail(item.fields, detail);
    const asked = value !== null && (value !== own || isGuess(item, detail));
    const set = (next: string) =>
      void batch.edit([item.id], () => backworkDetailFields(detail, next));
    return {
      detail,
      value,
      ...optionsFor(detail, [item], value),
      onPick: set,
      onAgree: !asked
        ? undefined
        : value === own
          ? () => void batch.edit([item.id], () => backworkAgreed(item, detail))
          : () => set(value),
    };
  };

  const publishMutation = usePublishBackworkDrafts();
  const { mutateAsync: publishSome } = publishMutation;
  const [publishing, setPublishing] = useState(false);
  const going = useRef(false);
  const publish = async () => {
    if (going.current) return;
    going.current = true;
    setPublishing(true);
    let sent = 0;
    try {
      // One that didn't save was put back, with a toast: look before it goes.
      if (!(await batch.settled())) return;
      const { ready } = backworkUploadView(batch.getState());
      const shared = backworkShared(ready, "class");
      const ids = ready.flatMap(({ draftId }) => draftId ?? []);
      for (let at = 0; at < ids.length; at += MAX_BACKWORK_DRAFT_BATCH) {
        const { published, failed } = await publishSome(
          ids.slice(at, at + MAX_BACKWORK_DRAFT_BATCH),
        );
        sent += published.length;
        batch.published(
          published.map(({ id }) => id),
          new Map(failed.map(({ id, message }) => [id, message])),
        );
      }
      if (sent > 0) {
        tell({
          line: W.published(sent),
          action: {
            label: W.seeThem,
            onAction: () =>
              onSeeThem(
                shared.all ? (shared.value?.toUpperCase() ?? null) : null,
              ),
          },
        });
      }
    } catch (error) {
      tell({
        failed: true,
        line: failureLine(error, W.cantPublish),
        again: canTryAgain(error) ? () => void publish() : undefined,
      });
    } finally {
      going.current = false;
      setPublishing(false);
    }
  };

  return {
    state,
    view,
    /** The caller's earlier drafts, which join the page once they are read. */
    drafts,
    shared: (items: readonly BackworkItem<F>[]) =>
      BACKWORK_SHARED_DETAILS.map((detail) => groupPill(items, detail)),
    filePill,
    /**
     * What a file's own bar sets: its kind and copy, then its class, professor
     * and term. `beside` the block that has those for the files it is with,
     * only the ones it says apart.
     */
    fileDetails: (
      item: BackworkItem<F>,
      { beside }: { beside: boolean },
    ): BackworkDetail[] => [
      "kind",
      ...(mayHaveCopy(item) ? (["copy"] as const) : []),
      ...(beside ? backworkApart(view, item) : BACKWORK_SHARED_DETAILS),
    ],
    picked,
    pick,
    clearPicked: () => setPicked(new Set()),
    selected,
    selectedPills: () =>
      [
        ...BACKWORK_SHARED_DETAILS,
        "kind" as const,
        ...(selected.every(mayHaveCopy) ? (["copy"] as const) : []),
      ].map(selectedPill),
    /**
     * Frapp Intelligence didn't sort them: it waits for a yes, or it failed.
     * Not while files are on their way, which a press would leave out.
     */
    canSort:
      view.total > 0 &&
      state.progress === null &&
      (state.sorting === "ask" || state.sorting === "failed"),
    publish: () => void publish(),
    publishing,
    unmet: backworkPublishUnmet(view, state.progress !== null),
  };
}
