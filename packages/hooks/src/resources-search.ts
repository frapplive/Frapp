"use client";

import { useMemo } from "react";
import { useBackworkFound, type BackworkFileRow } from "./backwork-classes";
import type { BackworkLibrary } from "./backwork-view";
import { isMinutesDocument } from "./document-library";
import { useKeptShowAll } from "./kept-view";
import { searchResources } from "./resources-browse";
import { useMinutesFound, type PostedMinutesRow } from "./resources-minutes";
import {
  SEARCH_SHOWN,
  type ResourceDocumentRow,
  type ResourceSearchLibrary,
  type ResourcesFailure,
  type ResourcesIndex,
  type ResourcesPlace,
} from "./resources-view";

/** One kind of thing a search found: the first few, and the way to the rest. */
export type SearchedKind<T> = {
  rows: readonly T[];
  count: number;
  /** Null once all of them show. */
  showAll: (() => void) | null;
};

function some<T>(
  found: readonly T[],
  [all, showAll]: [boolean, () => void],
): SearchedKind<T> {
  const cut = !all && found.length > SEARCH_SHOWN;
  return {
    rows: cut ? found.slice(0, SEARCH_SHOWN) : found,
    count: found.length,
    showAll: cut ? showAll : null,
  };
}

/**
 * A search of Resources, or of one folder, for web's and the phone's
 * `resources/resources-search.tsx`: its files, its meetings and, over all of
 * it for a member with Backwork, its backwork.
 */
export function useResourcesSearch({
  index,
  library,
  place,
  query,
  backwork,
  now,
}: {
  index: ResourcesIndex;
  library: ResourceSearchLibrary;
  place: ResourcesPlace | null;
  query: string;
  backwork: BackworkLibrary | null;
  now: Date;
}): {
  files: SearchedKind<{ doc: ResourceDocumentRow; where: string | null }>;
  meetings: SearchedKind<PostedMinutesRow>;
  backwork: SearchedKind<BackworkFileRow>;
  /** Backwork didn't load, so what it holds isn't searched. */
  backworkFailed: boolean;
  /** The files didn't load, so neither they nor the meetings are searched. */
  failed: ResourcesFailure | null;
  /** Nothing to draw: still reading what it searches, or nothing matches. */
  empty: "waiting" | "nothing" | null;
} {
  const shown = `${place?.key ?? ""}\u0000${query.trim()}`;
  const allFiles = useKeptShowAll("resources:all", shown);
  const allMeetings = useKeptShowAll("resources:all-meetings", shown);
  const allBackwork = useKeptShowAll("resources:all-backwork", shown);
  // Once per query, not per render: a search over a library of thousands
  // takes tens of milliseconds, and the field's keys must not wait on it.
  const { library: words, failed } = library;
  const { files, minutes } = useMemo(() => {
    const found = words ? searchResources(index, words, query, place) : [];
    return {
      files: found.filter(({ doc }) => !isMinutesDocument(doc)),
      minutes: found.map(({ doc }) => doc).filter(isMinutesDocument),
    };
  }, [index, words, query, place]);
  const meetings = useMinutesFound(minutes, query, now);
  const classes = useBackworkFound(backwork?.rows ?? null, query);
  const backworkFailed = !!backwork && !backwork.rows && backwork.failed;
  const none = files.length + meetings.length + classes.length === 0;
  return {
    files: some(files, allFiles),
    meetings: some(meetings, allMeetings),
    backwork: some(classes, allBackwork),
    backworkFailed,
    failed,
    empty:
      !words && !failed
        ? "waiting"
        : !none || backworkFailed || failed
          ? null
          : backwork && !backwork.rows
            ? "waiting"
            : "nothing",
  };
}
