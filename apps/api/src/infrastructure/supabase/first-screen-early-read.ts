import { INBOX_FIRST_PAGE_SIZE } from '@repo/validation';
import { chapterPeopleReads } from './chapter-people-reads';
import type { Database, FrappSupabaseClient } from './database.types';
import type { EarlyReadRequest } from './early-reads';
import { sharedReadKeys } from './shared-read-keys';
import { SupabaseQueryError } from './supabase-query-error';

/** The groups of rows `read_first_screen` can be asked for. */
export type FirstScreenPart =
  | 'people'
  | 'account'
  | 'chapters'
  | 'chat'
  | 'unread'
  | 'blocks'
  | 'events'
  | 'geofences'
  | 'files'
  | 'notices';

type FirstScreenRows = NonNullable<
  Database['public']['Functions']['read_first_screen']['Returns']
>;

/** The first files `ChapterDocumentService.hasVisible` looks through. */
export const FIRST_FILES_PAGE = 100;

/**
 * The rows of `parts` in one call (`read_first_screen`), keyed as the
 * repositories behind the bootstrap's sections read them.
 */
export async function readFirstScreenEarly(
  supabase: FrappSupabaseClient,
  { authUserId, chapterId }: EarlyReadRequest,
  parts: readonly FirstScreenPart[],
): Promise<ReadonlyMap<string, unknown>> {
  if (parts.length === 0) return new Map();
  const { data, error } = await supabase.rpc('read_first_screen', {
    p_auth_id: authUserId,
    p_chapter_id: chapterId,
    p_parts: [...new Set(parts)],
    p_files: FIRST_FILES_PAGE,
    p_notices: INBOX_FIRST_PAGE_SIZE,
  });
  if (error) throw new SupabaseQueryError(error);
  // Null for a caller the guards are about to refuse.
  return data ? firstScreenReads(data, chapterId) : new Map();
}

function firstScreenReads(
  rows: FirstScreenRows,
  chapterId: string,
): Map<string, unknown> {
  const userId = rows.user_id;
  const reads = new Map<string, unknown>([
    [sharedReadKeys.user(userId), rows.user],
    [sharedReadKeys.userSettings(userId), rows.settings],
    [sharedReadKeys.newFrappPreview(userId), rows.new_frapp_preview],
    [sharedReadKeys.releaseRing(userId), rows.release_ring],
    [sharedReadKeys.memberships(userId), rows.own_memberships],
    [sharedReadKeys.chapterChannels(chapterId), rows.channels],
    [sharedReadKeys.hiddenChannels(chapterId, userId), rows.hidden_channel_ids],
    [sharedReadKeys.chatCategories(chapterId), rows.categories],
    [sharedReadKeys.chatLevels(chapterId, userId), rows.levels],
    [sharedReadKeys.sidebarPreferences(chapterId, userId), rows.sidebar],
    [sharedReadKeys.sidebarPins(chapterId, userId), rows.pins],
    [sharedReadKeys.unreadCounts(chapterId, userId), rows.unread],
    [sharedReadKeys.blockedUserIds(chapterId, userId), rows.blocked_user_ids],
    [sharedReadKeys.chapterEvents(chapterId), rows.events],
    [sharedReadKeys.geofences(chapterId), rows.geofences],
    [sharedReadKeys.firstFiles(chapterId, FIRST_FILES_PAGE), rows.files],
    [sharedReadKeys.restrictedFolders(chapterId), rows.restricted_folders],
    [
      sharedReadKeys.newestNotices(chapterId, userId, INBOX_FIRST_PAGE_SIZE),
      rows.notices,
    ],
    [
      sharedReadKeys.newestChatNotices(
        chapterId,
        userId,
        INBOX_FIRST_PAGE_SIZE,
      ),
      rows.chat_notices,
    ],
  ]);
  for (const chapter of rows.own_chapters ?? []) {
    reads.set(sharedReadKeys.chapter(chapter.id), chapter);
  }
  if (rows.own_memberships) {
    const chapterIds = rows.own_memberships.map((m) => m.chapter_id);
    reads.set(sharedReadKeys.chapters(chapterIds), rows.own_chapters);
    reads.set(sharedReadKeys.currentSlugs(chapterIds), rows.slugs);
  }
  if (rows.members) {
    const people = rows as Parameters<typeof chapterPeopleReads>[0];
    for (const [key, value] of chapterPeopleReads(people, chapterId)) {
      reads.set(key, value);
    }
  }
  // A part that was not asked for has no answer, unlike one that is null.
  for (const [key, value] of reads) {
    if (value === undefined) reads.delete(key);
  }
  return reads;
}
