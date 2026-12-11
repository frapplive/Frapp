import type {
  ChapterDocument,
  ChapterDocumentFolder,
} from '../entities/chapter-document.entity';
import type { PostedMeetingSummary } from '../entities/meeting.entity';
import type { FolderLevel } from '../utils/document-access';

/**
 * The two Resources reads in one database trip each (#7606, PROOF ONLY): the
 * documents list and the folder list, with who-can-see decided in the
 * database. Way A (`SupabaseRpcResourcesReader`) calls a SQL function through
 * PostgREST; Way B (`PgResourcesReader`) sends the same statement straight to
 * Postgres. Paul picks one on #7606 and the other is deleted.
 */
export const RESOURCES_ONE_TRIP_READER = 'RESOURCES_ONE_TRIP_READER';

/** Which way `GET /documents` and `GET /documents/folders` read (#7606). */
export type ResourcesReadPath = 'today' | 'a' | 'b';

/** What a kept minutes row shows, as read (`postedMinutesFacts` builds it). */
export type OneTripMinutes = Pick<
  PostedMeetingSummary,
  | 'id'
  | 'event_name'
  | 'event_start_time'
  | 'meeting_type'
  | 'other_label'
  | 'content'
  | 'has_transcript'
>;

export interface OneTripDocuments {
  /** The rows the member sees, newest first, as `findByChapter` sorts them. */
  documents: ChapterDocument[];
  /** The posted minutes behind the minutes rows among them. */
  minutes: OneTripMinutes[];
}

/** A folder the member sees, with their level in it, in display order. */
export type OneTripFolder = ChapterDocumentFolder & {
  my_level: FolderLevel;
  my_can_add: boolean;
};

export interface OneTripDocumentsQuery {
  /** Only this folder's files (`null`: the top level). Left out: every folder. */
  folder?: string | null;
  /** Case-insensitive title substring. */
  search?: string;
  /** Include the rows that file posted minutes. */
  withMinutes: boolean;
}

export interface IResourcesOneTripReader {
  /** The way this reader is, for its span and log. */
  readonly path: Exclude<ResourcesReadPath, 'today'>;
  listDocuments(
    chapterId: string,
    userId: string,
    query: OneTripDocumentsQuery,
  ): Promise<OneTripDocuments>;
  listFolders(chapterId: string, userId: string): Promise<OneTripFolder[]>;
}
