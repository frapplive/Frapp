import { groupKindOpensChannels } from '@repo/validation';
import {
  isMinutesSeriesFolder,
  type DocumentsSummary,
} from '#domain/entities/chapter-document.entity';
import type { Database, FrappSupabaseClient } from './database.types';
import type { EarlyRead, EarlyReadRequest } from './early-reads';
import type { CoveredRows } from './request-reads';
import { sharedReadKeys } from './shared-read-keys';
import { SupabaseQueryError } from './supabase-query-error';

type ResourcesRows = NonNullable<
  Database['public']['Functions']['read_resources']['Returns']
>;

/**
 * `GET /v1/documents`' rows in one call (`read_resources`), for the whole
 * list. A folder's files or a search reads only the rows it names, as before.
 */
export const readDocumentsEarly: EarlyRead = async (supabase, request) => {
  const { folder, search } = request.query;
  if (folder !== undefined || search !== undefined) return new Map();
  const rows = await readResources(supabase, request, true);
  if (!rows) return new Map();
  return resourcesReads(rows, request.chapterId).set(
    sharedReadKeys.everyFile(request.chapterId),
    rows.files,
  );
};

/** `GET /v1/documents/folders`' rows in one call (`read_resources`). */
export const readDocumentFoldersEarly: EarlyRead = async (
  supabase,
  request,
) => {
  const rows = await readResources(supabase, request, false);
  return rows ? resourcesReads(rows, request.chapterId) : new Map();
};

/** `GET /v1/documents/summary`'s rows in one call (`read_resources_summary`). */
export const readDocumentsSummaryEarly: EarlyRead = async (
  supabase,
  { authUserId, chapterId },
) => {
  const { data, error } = await supabase.rpc('read_resources_summary', {
    p_auth_id: authUserId,
    p_chapter_id: chapterId,
  });
  if (error) throw new SupabaseQueryError(error);
  if (!data) return new Map();
  return resourcesReads(data, chapterId).set(
    sharedReadKeys.documentsSummary(chapterId, data.user_id),
    { files: data.files, counts: data.counts } satisfies DocumentsSummary,
  );
};

/** Null for a caller the guards are about to refuse. */
async function readResources(
  supabase: FrappSupabaseClient,
  { authUserId, chapterId }: EarlyReadRequest,
  everyFile: boolean,
): Promise<ResourcesRows | null> {
  const { data, error } = await supabase.rpc('read_resources', {
    p_auth_id: authUserId,
    p_chapter_id: chapterId,
    p_every_file: everyFile,
  });
  if (error) throw new SupabaseQueryError(error);
  return data;
}

function resourcesReads(
  rows: ResourcesRows,
  chapterId: string,
): Map<string, unknown> {
  const { files, folders, minutes, events } = rows;
  // Every id the call looked up, found or not: a deleted event's files keep
  // its id, and reading for it again would find nothing.
  const meetingIds = idsIn(files.map((file) => file.meeting_id));
  const eventIds = idsIn([
    ...files.map((file) => file.event_id),
    ...minutes.map((row) => row.event_id),
  ]);
  return new Map<string, unknown>([
    [sharedReadKeys.chapter(chapterId), rows.chapter],
    [
      sharedReadKeys.groupIdsOf(chapterId, rows.user_id),
      rows.memberships
        .filter((row) => groupKindOpensChannels(row.kind))
        .map((row) => row.group_id),
    ],
    [sharedReadKeys.documentFolders(chapterId), folders],
    [
      sharedReadKeys.filesOpenPastFolder(chapterId),
      files.filter(
        (file) => file.also_seen_by !== null || file.event_id !== null,
      ),
    ],
    [
      sharedReadKeys.filesByFolder(chapterId),
      {
        ids: folders.filter(isMinutesSeriesFolder).map((folder) => folder.name),
        rows: files,
      } satisfies CoveredRows,
    ],
    [
      sharedReadKeys.filesByMeeting(chapterId),
      { ids: meetingIds, rows: files } satisfies CoveredRows,
    ],
    [
      sharedReadKeys.postedMinutes(chapterId),
      { ids: meetingIds, rows: minutes } satisfies CoveredRows,
    ],
    [
      sharedReadKeys.eventsById(chapterId),
      { ids: eventIds, rows: events } satisfies CoveredRows,
    ],
  ]);
}

function idsIn(ids: readonly (string | null)[]): string[] {
  return ids.filter((id) => id !== null);
}
