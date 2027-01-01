import { formatChangedDay } from "@repo/formatting";
import type { TicketColour } from "@repo/theme/paper";
import { isDriveCopy } from "@repo/validation";
import {
  fileKind,
  type FileKind,
  type LibrarySourceDocument,
} from "./document-library";
import { FILE_KIND_WORD, documentChangedAt } from "./resources-browse";
import { RESOURCES_WORDS } from "./resources-view";

/**
 * A file as Resources draws it on web and the phone: its kind in the letters
 * people know it by on a coloured tile, its name, and one line saying where
 * it lives and when it changed.
 */

export type FileTileLook = {
  /** The letters on the tile, or null where a symbol stands for it. */
  says: string | null;
  color: TicketColour;
};

const TILES: Record<FileKind, FileTileLook> = {
  minutes: { says: null, color: "plain" },
  pdf: { says: "PDF", color: "coral" },
  word: { says: "DOC", color: "sky" },
  slides: { says: "PPT", color: "amber" },
  spreadsheet: { says: "XLS", color: "green" },
  image: { says: "IMG", color: "pink" },
  other: { says: null, color: "plain" },
};

export function fileTile(kind: FileKind): FileTileLook {
  return TILES[kind];
}

export type FileRowWords = {
  title: string;
  /** Where it lives and when it changed: "Finance · October 25". */
  meta: string;
  /** The row said aloud, with the kind its tile only draws. */
  label: string;
};

export function fileRowWords(
  doc: LibrarySourceDocument & {
    drive_file_id?: string | null;
    drive_modified_at?: string | null;
  },
  { where = null, now }: { where?: string | null; now: Date },
): FileRowWords {
  const facts = [where, formatChangedDay(documentChangedAt(doc), now)].filter(
    (fact): fact is string => !!fact,
  );
  return {
    title: doc.title,
    meta: facts.join(" · "),
    label: [
      doc.title,
      FILE_KIND_WORD[fileKind(doc)],
      ...facts,
      ...(isDriveCopy(doc) ? [RESOURCES_WORDS.fromDriveMark] : []),
    ].join(", "),
  };
}
