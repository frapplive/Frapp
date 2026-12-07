import { fileKind, type FileKind } from "./document-library";
import {
  changedTime,
  documentChangedAt,
  resourcePlaceOf,
  type ResourceDocumentSource,
  type ResourceFolderSource,
  type ResourceIndex,
} from "./resources-browse";

/**
 * Changed lately, what Resources opens on (cutover 3C, #6453; board R4Docs):
 * "It opens on what changed lately, because 20 of 4,172 files moved this
 * month. A burst of uploads to one folder is one row." (manifest note
 * `s-r4-change`).
 *
 * "Changed" is `documentChangedAt`: a Drive copy's own modified time, else
 * when the file was added. The API records no time for a rename or a new
 * version made in Frapp, so neither shows here yet.
 *
 * The burst rule was left open on the canvas ("same folder, same kind, how
 * many days. Not worked out."). This one is plan 160's, which Paul approved
 * on 2026-12-07: {@link BURST_MIN_FILES} or more files of one kind in one
 * folder, each within {@link BURST_WINDOW_DAYS} days of the newest of them,
 * read as one row that opens the folder ("13 images added to Receipts").
 * The API can't tell a file added from one edited, so a burst counts both;
 * the row says "added", as the board does, which is what a run of photos or
 * scans is.
 */

/** How far back "lately" reaches: the month the canvas counts by. */
export const CHANGED_LATELY_DAYS = 30;

/** The fewest files of one kind in one folder that read as one row. */
export const BURST_MIN_FILES = 3;

/** How close to its newest file a burst's files changed, in days. */
export const BURST_WINDOW_DAYS = 7;

const DAY_MS = 86_400_000;

export type ChangedLatelyRow<D extends ResourceDocumentSource> =
  | {
      type: "file";
      doc: D;
      kind: FileKind;
      /** Its folder's path, or null at the top. */
      where: string | null;
      changedAt: string;
    }
  | {
      type: "burst";
      kind: FileKind;
      /** The files, newest first. */
      docs: D[];
      /** The folder they are in: its place's key, to open it. */
      folderKey: string;
      /** The folder's own name ("Receipts"). */
      folderLabel: string;
      /** The folder's path ("Committees / Stewardship / Fall 2026 / Receipts"). */
      where: string;
      /** The newest of them. */
      changedAt: string;
    };

/** A kind's files, counted: "13 images", "1 PDF". */
const KIND_NOUNS: Record<FileKind, readonly [one: string, many: string]> = {
  minutes: ["set of minutes", "sets of minutes"],
  pdf: ["PDF", "PDFs"],
  word: ["Word file", "Word files"],
  slides: ["slide deck", "slide decks"],
  spreadsheet: ["spreadsheet", "spreadsheets"],
  image: ["image", "images"],
  other: ["file", "files"],
};

/** A burst row's title: "13 images added to Receipts". */
export function burstTitle(row: {
  kind: FileKind;
  docs: readonly unknown[];
  folderLabel: string;
}): string {
  const [one, many] = KIND_NOUNS[row.kind];
  const count = row.docs.length;
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many} added to ${row.folderLabel}`;
}

/**
 * What changed in the last `days` days, newest first, bursts folded. `now`
 * is passed so a screen's clock (and a spec's) decides what "lately" is. A
 * file dated after `now` (a clock that disagrees) still counts.
 */
export function changedLately<
  F extends ResourceFolderSource,
  D extends ResourceDocumentSource,
>(
  index: ResourceIndex<F, D>,
  { now, days = CHANGED_LATELY_DAYS }: { now: Date; days?: number },
): ChangedLatelyRow<D>[] {
  const since = now.getTime() - days * DAY_MS;
  type Recent = { doc: D; kind: FileKind; time: number; changedAt: string };
  const singles: Recent[] = [];
  const groups = new Map<string, Recent[]>();
  for (const doc of index.documents) {
    const changedAt = documentChangedAt(doc);
    const time = changedTime(changedAt);
    if (time === null || time < since) continue;
    const recent: Recent = { doc, kind: fileKind(doc), time, changedAt };
    const place = resourcePlaceOf(index, doc);
    // Minutes are each their own meeting, and a file at the top has no
    // folder to open: neither folds.
    if (place === null || recent.kind === "minutes") {
      singles.push(recent);
      continue;
    }
    const key = `${place.key}\u0000${recent.kind}`;
    const group = groups.get(key);
    if (group) group.push(recent);
    else groups.set(key, [recent]);
  }

  const rows: { row: ChangedLatelyRow<D>; time: number }[] = [];
  const single = (recent: Recent) =>
    rows.push({
      row: {
        type: "file",
        doc: recent.doc,
        kind: recent.kind,
        where: resourcePlaceOf(index, recent.doc)?.where ?? null,
        changedAt: recent.changedAt,
      },
      time: recent.time,
    });
  for (const recent of singles) single(recent);
  for (const group of groups.values()) {
    group.sort((a, b) => b.time - a.time);
    for (let start = 0; start < group.length;) {
      const newest = group[start]!;
      let end = start + 1;
      while (
        end < group.length &&
        newest.time - group[end]!.time <= BURST_WINDOW_DAYS * DAY_MS
      ) {
        end += 1;
      }
      const run = group.slice(start, end);
      const place = resourcePlaceOf(index, newest.doc);
      if (run.length >= BURST_MIN_FILES && place) {
        rows.push({
          row: {
            type: "burst",
            kind: newest.kind,
            docs: run.map((recent) => recent.doc),
            folderKey: place.key,
            folderLabel: place.label,
            where: place.where,
            changedAt: newest.changedAt,
          },
          time: newest.time,
        });
        start = end;
      } else {
        // Only the newest steps out: the next file may lead a burst that
        // this one was too far ahead of to join.
        single(newest);
        start += 1;
      }
    }
  }

  return rows
    .sort(
      (a, b) =>
        b.time - a.time || rowTitle(a.row).localeCompare(rowTitle(b.row)),
    )
    .map(({ row }) => row);
}

function rowTitle(row: ChangedLatelyRow<ResourceDocumentSource>): string {
  return row.type === "file" ? row.doc.title : burstTitle(row);
}
