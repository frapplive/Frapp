import type {
  ChapterDocument,
  ChapterDocumentFolder,
} from '#domain/entities/chapter-document.entity';
import type { FolderLevel } from '#domain/utils/document-access';
import type {
  OneTripDocuments,
  OneTripDocumentsQuery,
  OneTripFolder,
  OneTripMinutes,
} from '#domain/repositories/resources-one-trip-reader.interface';
import { newestFirst } from '../supabase/repositories/supabase-chapter-document.repository';
import { displayOrder } from '../supabase/repositories/supabase-chapter-document-folder.repository';
import { escapeLikePattern } from '../supabase/supabase.utils';

/**
 * What both ways of the one-trip Resources reads share (#7606, PROOF ONLY):
 * the arguments they send and how they read the one JSON answer the database
 * builds (`documents_list_for` / `document_folders_for` in migration
 * 20261211033614), so Way A and Way B differ only in how the statement
 * reaches Postgres.
 */

/** The six arguments of `documents_list_for`, in order. */
export function documentsListArgs(
  chapterId: string,
  userId: string,
  query: OneTripDocumentsQuery,
): [string, string, boolean, string | null, string | null, boolean] {
  return [
    chapterId,
    userId,
    query.folder !== undefined,
    query.folder ?? null,
    query.search ? titlePattern(query.search) : null,
    query.withMinutes,
  ];
}

/**
 * The `ilike` pattern today's read sends through PostgREST: the search
 * escaped (`escapeLikePattern`), wrapped in `%`, and with each `*` read as
 * `%`, which PostgREST does to an `ilike` value before Postgres sees it. Kept
 * so the answer matches today's; a search holding `*` over-matches in both.
 */
export function titlePattern(search: string): string {
  return `%${escapeLikePattern(search)}%`.replace(/\*/g, '%');
}

interface DocumentsAnswer {
  documents: { row: ChapterDocument; hide_held_folder: boolean }[];
  minutes: OneTripMinutes[];
}

interface FolderAnswer {
  row: ChapterDocumentFolder;
  my_level: FolderLevel;
  my_can_add: boolean;
}

/** `documents_list_for`'s answer as the list returns it. */
export function readDocumentsAnswer(answer: unknown): OneTripDocuments {
  const { documents, minutes } = answer as DocumentsAnswer;
  return {
    documents: documents
      .map(({ row, hide_held_folder }) =>
        // A held Drive copy names the folder Drive put it in (#5220); a
        // reader who can't see that folder gets no hint it exists.
        hide_held_folder ? { ...row, drive_held_folder_id: null } : row,
      )
      .sort(newestFirst),
    minutes,
  };
}

/** `document_folders_for`'s answer as the folder list returns it. */
export function readFoldersAnswer(answer: unknown): OneTripFolder[] {
  return (answer as FolderAnswer[])
    .map(({ row, my_level, my_can_add }) => ({ ...row, my_level, my_can_add }))
    .sort(displayOrder);
}
