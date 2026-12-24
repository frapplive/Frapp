"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import {
  formatDayHeading,
  parseInstantOrBareLocalNoon,
} from "@repo/formatting";
import {
  isNewChapter,
  isOptionalSetupLine,
  SETUP_CHECKLIST_DISMISS_KEY,
  SETUP_CHECKLIST_WORDS,
  setupLinesFor,
  type RecruitmentModel,
  TOAST_UNDO_WORD,
  type SetupLineKey,
} from "@repo/validation";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { canTryAgain, failureLine } from "./error-copy";
import { readsState, type ReadsState } from "./first-try";
import { useCurrentChapter, useListChapters } from "./use-chapters";
import type { Notice } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useDismissOpsNudge } from "./use-members";
import { useNowDate } from "./use-now";
import { useMyPermissions } from "./use-user";

/**
 * The officer setup checklist (#6563; `spec/product/modules.md` § Setup
 * checklist), one set of rules for both apps: the row over the channel list
 * and the page it opens. The API works out the lines; which officers it is
 * for, its words and when it goes are here.
 */

type SetupLine = components["schemas"]["ChapterSetupLineDto"];

export const setupChecklistKeys = createChapterQueryKeys("setup-checklist");

/** How often an open list asks again; opening the page asks at once. */
const SETUP_POLL_MS = 60_000;

/** One line, in words. */
export interface SetupRow {
  key: SetupLineKey;
  title: string;
  /** What the chapter has so far: "12 here, 6 invites waiting". */
  meta: string;
  done: boolean;
}

export interface SetupList {
  rows: SetupRow[];
  done: number;
  total: number;
  /** "1 of 5 done". */
  progress: string;
}

function eventMeta(line: SetupLine, now: Date): string {
  const at = parseInstantOrBareLocalNoon(line.starts_at ?? "");
  const day = at ? formatDayHeading(at, now) : null;
  return [line.name, day].filter(Boolean).join(", ");
}

/** What a line says under its title. */
export function setupLineMeta(line: SetupLine, now: Date): string {
  const words = SETUP_CHECKLIST_WORDS;
  switch (line.key) {
    case "council-chapters": {
      const waiting = line.waiting ?? 0;
      if (!line.done) return words.noChapters;
      return [
        line.count && words.inCouncil(line.count),
        waiting && words.waiting(waiting),
      ]
        .filter(Boolean)
        .join(", ");
    }
    case "council-officers":
    case "members": {
      const waiting = line.waiting ?? 0;
      if (!line.done) return words.justYou;
      return [words.here(line.count ?? 0), waiting && words.waiting(waiting)]
        .filter(Boolean)
        .join(", ");
    }
    case "roles":
      if (line.only_you) return words.onlyYouHaveOne;
      return line.count ? words.haveOne(line.count) : words.nobodyHasOne;
    case "event":
      return line.done ? eventMeta(line, now) : words.noEvent;
    case "document":
      return line.name ?? words.noDocument;
    case "council-season":
      return line.name ?? words.noSeason;
    case "council-form":
      return line.done ? words.formOpen : words.formNotOpen;
    case "council-school":
      if (!line.done) return words.optional;
      return line.name ?? words.addresses(line.count ?? 0);
  }
}

/** The list from what was read. An optional line is in it, and not counted. */
export function setupList(lines: readonly SetupLine[], now: Date): SetupList {
  const rows = lines.map((line) => ({
    key: line.key,
    title: SETUP_CHECKLIST_WORDS.lines[line.key],
    meta: setupLineMeta(line, now),
    done: line.done,
  }));
  const counted = rows.filter((row) => !isOptionalSetupLine(row.key));
  const done = counted.filter((row) => row.done).length;
  return {
    rows,
    done,
    total: counted.length,
    progress: SETUP_CHECKLIST_WORDS.progress(done, counted.length),
  };
}

const NO_LINES: readonly SetupLineKey[] = [];

/**
 * The lines this officer is offered in the open chapter: the ones they can
 * do, in a chapter's first 60 days, until they hide it. `null` while that
 * isn't known, with the reads it is still waiting on.
 */
function useOfferedLines(now: Date) {
  const chapterRead = useCurrentChapter();
  const permissionsRead = useMyPermissions();
  const membershipsRead = useListChapters();
  const chapterId = useActiveChapterId();
  const reads = [chapterRead, permissionsRead, membershipsRead];
  return {
    keys: offeredLines(
      chapterId,
      chapterRead.data as OfferedChapter | undefined,
      permissionsRead.data?.permissions,
      membershipsRead.data,
      now,
    ),
    waitingOn: reads.filter((read) => read.data === undefined),
  };
}

type OfferedChapter = {
  enabled_modules?: Record<string, boolean> | null;
  recruitment_model?: RecruitmentModel | null;
};

function offeredLines(
  chapterId: string | null | undefined,
  chapter: OfferedChapter | undefined,
  permissions: readonly string[] | undefined,
  memberships: ReturnType<typeof useListChapters>["data"],
  now: Date,
): readonly SetupLineKey[] | null {
  if (!memberships || !chapter || !Array.isArray(permissions)) return null;
  const membership = memberships.find((row) => row.chapter_id === chapterId);
  if (
    !membership ||
    !isNewChapter(membership.chapter.created_at, now) ||
    membership.dismissed_ops_nudges?.includes(SETUP_CHECKLIST_DISMISS_KEY)
  ) {
    return NO_LINES;
  }
  return setupLinesFor(permissions, chapter.enabled_modules, {
    kind: membership.kind ?? membership.chapter.kind ?? "chapter",
    recruitmentModel: chapter.recruitment_model,
  });
}

export interface SetupChecklist {
  /** `null` while it isn't known whether this officer has one. */
  offered: boolean | null;
  title: string;
  /** `null` until it has loaded. */
  list: SetupList | null;
  /** Every line of theirs but an optional one is done, a previewed role's or not. */
  finished: boolean;
  failed: boolean;
  retrying: boolean;
  retry: () => void;
  /** Where it stands with its reads, for the place its row holds. */
  state: ReadsState;
}

/**
 * The checklist's read. `inFront` is whether the screen asking is the one
 * the member is looking at: coming back to it from the screen a line opened
 * asks again, so the line ticks as they arrive.
 */
export function useSetupChecklist({
  inFront = true,
}: { inFront?: boolean } = {}): SetupChecklist {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const now = useNowDate();
  const { keys, waitingOn } = useOfferedLines(now);
  const offered = keys === null ? null : keys.length > 0;
  const name = (useCurrentChapter().data as { name?: string } | undefined)
    ?.name;
  const query = useQuery({
    queryKey: setupChecklistKeys.detail(chapterId ?? "", "mine"),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chapters/current/setup", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: offered === true && !!chapterId,
    staleTime: SETUP_POLL_MS / 2,
    refetchOnMount: "always",
    refetchInterval: SETUP_POLL_MS,
  });
  const { refetch } = query;
  const wasInFront = useRef(inFront);
  useEffect(() => {
    if (inFront && !wasInFront.current && offered) void refetch();
    wasInFront.current = inFront;
  }, [inFront, offered, refetch]);
  const lines = query.data?.lines;
  // "View as a role" offers that role's lines, out of the viewer's own.
  const offeredKeys = keys?.join() ?? "";
  const list = useMemo(() => {
    if (!offeredKeys || !lines) return null;
    const shown = offeredKeys.split(",");
    return setupList(
      lines.filter((line) => shown.includes(line.key)),
      now,
    );
  }, [offeredKeys, lines, now]);
  return {
    offered,
    title: SETUP_CHECKLIST_WORDS.title(name),
    list,
    // A line that was asked for and never answered isn't done.
    finished:
      !!keys?.length &&
      keys.every((key) => lines?.some((line) => line.key === key)) &&
      !!lines?.every((line) => line.done || isOptionalSetupLine(line.key)),
    failed:
      keys === null
        ? waitingOn.some((read) => read.isError)
        : list === null && query.isError,
    state:
      keys === null
        ? readsState(waitingOn)
        : offered
          ? readsState([query])
          : "in",
    retrying: [query, ...waitingOn].some((read) => read.isFetching),
    retry: () => {
      for (const read of keys === null ? waitingOn : [query]) {
        void read.refetch();
      }
    },
  };
}

/**
 * The row over the channel list, or `null` for none: while it loads, when
 * its read failed (the list is a help, never a hole in the page) and once
 * every line is done. Done is for good: with the page closed it is put away
 * as Hide does, so deleting the only event later doesn't bring it back.
 */
export function useSetupRow({
  inFront = true,
  pageOpen = false,
}: { inFront?: boolean; pageOpen?: boolean } = {}): {
  title: string;
  list: SetupList;
} | null {
  const chapterId = useActiveChapterId();
  const { title, list, finished } = useSetupChecklist({ inFront });
  const { mutate } = useDismissOpsNudge();
  // Off screen on the phone, the page may be open over the list.
  const over = finished && inFront && !pageOpen;
  const putAway = useRef<string | null>(null);
  useEffect(() => {
    if (!over || !chapterId || putAway.current === chapterId) return;
    putAway.current = chapterId;
    mutate({ module_key: SETUP_CHECKLIST_DISMISS_KEY });
  }, [over, chapterId, mutate]);
  return list === null || list.total === 0 || over ? null : { title, list };
}

/** Where `useSetupRow` stands with its reads, for the place it holds. */
export function useSetupRowState(): ReadsState {
  return useSetupChecklist().state;
}

/** Hide setup, with one Undo. `notify` is the app's `tellNoticeAs`. */
export function useHideSetup(notify: (notice: Notice) => void) {
  const write = useDismissOpsNudge().mutateAsync;
  return useCallback(() => {
    const failed = (error: unknown, again: () => void) =>
      notify({
        line: failureLine(error, SETUP_CHECKLIST_WORDS.hideFailed),
        failed: true,
        again: canTryAgain(error) ? again : undefined,
      });
    const bringBack = () =>
      void write({
        module_key: SETUP_CHECKLIST_DISMISS_KEY,
        dismissed: false,
      }).catch((error: unknown) => failed(error, bringBack));
    const hide = () =>
      void write({ module_key: SETUP_CHECKLIST_DISMISS_KEY }).then(
        () => {
          let undone = false;
          notify({
            line: SETUP_CHECKLIST_WORDS.hidden,
            action: {
              label: TOAST_UNDO_WORD,
              onAction: () => {
                if (undone) return;
                undone = true;
                bringBack();
              },
            },
          });
        },
        (error: unknown) => failed(error, hide),
      );
    hide();
  }, [notify, write]);
}
