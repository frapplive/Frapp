import { isUUID } from 'class-validator';
import type { Database } from './database.types';
import type { EarlyRead } from './early-reads';
import type { MessageRows } from './request-reads';
import { sharedReadKeys } from './shared-read-keys';
import { SupabaseQueryError } from './supabase-query-error';

type Functions = Database['public']['Functions'];
type ChapterPeopleRows = Functions['read_chapter_people']['Returns'];
type ChannelOpenRows = NonNullable<Functions['read_channel_open']['Returns']>;

/**
 * The newest page a channel opens on. The clients' `FIRST_PAGE_LIMIT`
 * (`packages/chat-core/src/history.ts`); a client reading another size reads
 * `GET :id/messages` as before.
 */
export const CHANNEL_OPEN_PAGE_LIMIT = 50;

/**
 * `GET /v1/channels/:id/open`'s rows in one call (`read_channel_open`), keyed
 * as the repositories behind `ChatChannelOpenService` read them.
 */
export const readChannelOpenEarly: EarlyRead = async (
  supabase,
  { authUserId, chapterId, params },
) => {
  const channelId = params.id;
  // `ParseUUIDPipe` answers this one, after the guards.
  if (typeof channelId !== 'string' || !isUUID(channelId)) return new Map();
  const { data, error } = await supabase.rpc('read_channel_open', {
    p_auth_id: authUserId,
    p_chapter_id: chapterId,
    p_channel_id: channelId,
    p_limit: CHANNEL_OPEN_PAGE_LIMIT,
  });
  if (error) throw new SupabaseQueryError(error);
  // Null for a caller the guards are about to refuse.
  return data ? channelOpenReads(data, chapterId, channelId) : new Map();
};

function channelOpenReads(
  rows: ChannelOpenRows,
  chapterId: string,
  channelId: string,
): Map<string, unknown> {
  const reads = new Map<string, unknown>([
    [sharedReadKeys.channel(chapterId, channelId), rows.channel],
  ]);
  if (rows.channel === null) return reads;
  for (const [key, value] of chapterPeopleReads(rows, chapterId)) {
    reads.set(key, value);
  }
  const messageIds = rows.messages.map((message) => message.id);
  const onPage = (found: MessageRows['rows']): MessageRows => ({
    messageIds,
    rows: found,
  });
  reads.set(
    sharedReadKeys.newestMessages(channelId, CHANNEL_OPEN_PAGE_LIMIT),
    rows.messages,
  );
  for (const line of rows.background_lines) {
    reads.set(sharedReadKeys.message(line.id), line);
  }
  reads.set(
    sharedReadKeys.blockedUserIds(chapterId, rows.user_id),
    rows.blocked_user_ids,
  );
  reads.set(sharedReadKeys.messageActions, onPage(rows.actions));
  reads.set(
    sharedReadKeys.messageAttachments(channelId),
    onPage(rows.attachments),
  );
  reads.set(
    sharedReadKeys.messageLinkImages(channelId),
    onPage(rows.link_images),
  );
  return reads;
}

/** What `read_chapter_people` answers, by the key each part is read under. */
function chapterPeopleReads(
  rows: ChapterPeopleRows,
  chapterId: string,
): [string, unknown][] {
  return [
    [sharedReadKeys.chapter(chapterId), rows.chapter],
    [sharedReadKeys.roster(chapterId), rows.members],
    [
      sharedReadKeys.displayIdentities(rows.members.map((m) => m.user_id)),
      rows.identities,
    ],
    [sharedReadKeys.chapterRoles(chapterId), rows.roles],
    [sharedReadKeys.chapterTiers(chapterId), rows.tiers],
    [sharedReadKeys.chapterGroups(chapterId), rows.groups],
    [sharedReadKeys.groupMemberships(chapterId), rows.memberships],
  ];
}
