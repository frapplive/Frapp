import {
  channelAccessEntry,
  channelListEntry,
  isOneToOne,
  type ChatMessageChange,
} from '@repo/validation';
import { SystemPermissions } from '../constants/permissions';
import type {
  ChannelSeat,
  ChannelType,
  OpenedChannel,
  SharedChannel,
} from '../entities/chat.entity';
import type { Role } from '../entities/role.entity';
import {
  NotAllowedError,
  NotFoundError,
  type DomainError,
} from '../errors/domain-error';
import { sharedChatRefusal } from '../errors/shared-chat-refusal';

/**
 * The chat channel-access predicate, shared by every chat and search path in
 * the API: cold reads, the hot-path send and react controllers
 * (`ChatSendService.sendMessage`, `ChatReactionService.recordMessageAction`), and
 * search. Pure: no I/O, no framework imports. Callers perform their own TRUSTED
 * database lookups (channel record, the caller's chapter membership, and what
 * the caller holds, which every channel needs) and feed them in here. Centralizing the rule prevents the layers from drifting apart,
 * which is how cross-tenant authorization holes appear. Its database twin is
 * `can_read_chat_channel` (last redefined in migration 20261130163446).
 *
 * Every chat route sits behind `members:view` (`ChatController`'s class
 * guard), and so does the twin, so the predicate requires it too (#5643):
 * the paths no route guards, the push audience and the AI catch-up, then
 * refuse a member whose roles here carry neither `members:view` nor `*`.
 *
 * Moved out of `@repo/validation` (#3268). The lists' entry spelling is still
 * shared from there (`channel-access-lists.ts`), so the editor and this
 * predicate agree on what an entry is.
 */

/** The trusted channel fields the access decision depends on. */
export interface ChannelAccessRecord {
  /**
   * A {@link ChannelType}, widened to `string` because it is read off a
   * stored row: an unknown value is denied, never trusted.
   */
  type: string;
  member_ids: string[] | null;
  /**
   * Who can see a PUBLIC or ROLE_GATED channel (#3722): `null` is everyone in
   * the chapter, a list admits members holding any entry in it
   * (`tier:<id>`, `role:<id>`, `group:<id>`, `user:<id>`). An empty list admits
   * nobody but `*`.
   * Ignored for PRIVATE / DM / GROUP_DM, which `member_ids` decides.
   */
  who_can_see: string[] | null;
  /**
   * Who can post there: `null` is everyone who can see it, a list admits
   * those of them holding an entry in it. Only consulted for a write.
   */
  who_can_post: string[] | null;
  /**
   * Set once a GROUP_DM's membership drops to <= 1 via the leave endpoint
   * (#348). Only consulted for a write operation, where it denies
   * unconditionally: no permission clears it, since there is no "unarchive"
   * flow. Safe to omit for read checks: an archived channel stays directly
   * readable by whoever is still in `member_ids`.
   */
  archived_at?: string | null;
  /**
   * The chapter's audit-log channel (`#chapter-audit`, #3909). System-write
   * only: every member write is denied, with no permission that clears it,
   * because only the server's audit mirror posts there. Safe to omit for read
   * checks.
   */
  is_audit_log?: boolean | null;
}

/**
 * Operation the predicate is being consulted for. Defaults to "read".
 *
 * - `read`: see the channel.
 * - `post`: write in the timeline (who can post decides).
 * - `vote`: take part in something already readable (a poll). Who can post
 *   decides it as for `post`.
 * - `thread`: write inside a message thread (#3785). Authored content, so
 *   archive and the audit log apply as for `post`, but not who can post: any
 *   member who can read an announcement may thread under it
 *   (Winston, 2026-11-10; spec/behavior/chat/README.md § Message threads).
 * - `close`: end something already readable (a poll, #4046). Archive and the
 *   audit log apply, but not who can post: the caller
 *   decides who may close (the poll's creator, or `channels:manage`), and a
 *   creator dropped from a read-only channel's posters must still be able to
 *   end their own poll.
 * - `answer`: fill in something already readable that every reader may
 *   answer (a form card's answers, #3926; a chat card's poll vote and a
 *   sign-up claim, #4695). Archive and the audit log apply,
 *   as for `close`, but not who can post: a form posted
 *   in an announcement channel is for everyone who can read it.
 * - `modify`: change a message already in the channel without writing new
 *   content: delete it, flag or unflag it, pin or unpin it. Who may do it to
 *   which message is the caller's rule (the sender, or `channels:manage`).
 *   Neither archive nor the audit log refuses it here, since which change it
 *   is and to which line decides that: `ChannelAccessService` applies the
 *   audit log's own rule (`auditLogAllowsChange` in `@repo/validation`) with
 *   the message in hand. An archived group DM takes it, as it did when these
 *   authorized as a read, so a member can still delete their own message
 *   there.
 */
export type ChannelOperation =
  'read' | 'post' | 'vote' | 'thread' | 'close' | 'answer' | 'modify';

/**
 * What a member holds that a list can name, resolved from a TRUSTED read of
 * their roles in the channel's chapter (`RbacService.getChannelAccessHolder`,
 * or `getChapterMemberAccess` for a whole chapter).
 */
export interface ChannelAccessHolder {
  /**
   * `role:<id>` for each role they hold here, `tier:<id>` for its tier,
   * `group:<id>` for each group they are in (#4076) when those were read, and
   * `user:<id>` for the member themselves (#8451).
   */
  entries: ReadonlySet<string>;
  /**
   * Holds `*` (the President). Passes every list, so a chapter can't lock
   * itself out.
   */
  wildcard: boolean;
  /**
   * One of their roles here carries `members:view` or `*` (#5643). Every
   * chat route requires it, as does `can_read_chat_channel`, so
   * {@link canAccessChannel} refuses every channel without it.
   */
  holdsMembersView: boolean;
}

/**
 * A holder with nothing: decides every list as an empty role set would, and
 * reads no channel, since it carries no `members:view`.
 */
export const EMPTY_ACCESS_HOLDER: ChannelAccessHolder = {
  entries: new Set(),
  wildcard: false,
  holdsMembersView: false,
};

/**
 * An ordinary member: `members:view`, the floor every chat read requires, and
 * no list entry, so it reads exactly the channels every member reads.
 */
export const MEMBER_ACCESS_HOLDER: ChannelAccessHolder = {
  ...EMPTY_ACCESS_HOLDER,
  holdsMembersView: true,
};

/**
 * What a member holds, from the roles they hold in one chapter. The caller
 * passes only roles already re-scoped to that chapter (a member's `role_ids`
 * is not foreign-keyed, so a stale or foreign id must contribute nothing).
 *
 * `*` comes from a role's own `permissions`; custom roles never carry it
 * (`flattenPermissionSets`), so they are not read.
 *
 * `groupIds` are the groups they are in (#4076), read from
 * `chapter_group_memberships` only when a list can name one
 * ({@link listsNameGroups}). A group carries no permissions, so it adds
 * entries and nothing else.
 */
export function accessHolderFromRoles(
  roles: readonly Pick<Role, 'id' | 'tier_id' | 'permissions'>[],
  groupIds: readonly string[] = [],
  userId?: string,
): ChannelAccessHolder {
  const entries = new Set<string>(
    groupIds.map((groupId) => channelAccessEntry('group', groupId)),
  );
  if (userId) entries.add(channelListEntry('user', userId));
  let wildcard = false;
  let holdsMembersView = false;
  for (const role of roles) {
    entries.add(channelAccessEntry('role', role.id));
    if (role.tier_id) entries.add(channelAccessEntry('tier', role.tier_id));
    const permissions = role.permissions ?? [];
    if (permissions.includes('*')) wildcard = true;
    if (permissions.includes(SystemPermissions.MEMBERS_VIEW)) {
      holdsMembersView = true;
    }
  }
  return {
    entries,
    wildcard,
    holdsMembersView: holdsMembersView || wildcard,
  };
}

export interface ChannelAccessInput {
  channel: ChannelAccessRecord;
  /** App-level user id, resolved from the session, never the client payload. */
  userId: string;
  /** Whether the caller is an active member of the chapter that owns the channel. */
  isChapterMember: boolean;
  /**
   * What the caller holds in that chapter, resolved from a trusted read of
   * their roles. Every channel needs it, since `members:view` decides every
   * read (#5643).
   */
  holder: ChannelAccessHolder;
  /** What the caller is trying to do. `"read"` (default) checks visibility. */
  operation?: ChannelOperation;
}

const MEMBER_LIST_TYPES: ReadonlySet<string> = new Set<ChannelType>([
  'PRIVATE',
  'DM',
  'GROUP_DM',
]);
const LIST_TYPES: ReadonlySet<string> = new Set<ChannelType>([
  'PUBLIC',
  'ROLE_GATED',
]);

/**
 * Whether `list` admits `holder`: `null` admits everyone, `*` passes any list.
 * Documents' who can see asks the same (`document-access.ts`).
 */
export function listAdmits(
  list: readonly string[] | null,
  holder: ChannelAccessHolder,
): boolean {
  if (list === null) return true;
  if (holder.wildcard) return true;
  return list.some((entry) => holder.entries.has(entry));
}

/**
 * Whether either of a channel's lists names a group (#4076), so a holder for
 * it must carry the member's groups. Groups cost a read of their own, so the
 * chat hot path makes it only for a channel where one can decide; on any
 * other channel a holder without them decides exactly the same.
 */
export function listsNameGroups(
  channel: Pick<ChannelAccessRecord, 'who_can_see' | 'who_can_post'>,
): boolean {
  const named = (list: readonly string[] | null) =>
    (list ?? []).some((entry) => entry.startsWith('group:'));
  return named(channel.who_can_see) || named(channel.who_can_post);
}

/**
 * Whether a channel takes message threads (#3785). Channels and group DMs do,
 * read-only ones included; two people's own conversation does not in slice 1,
 * and the audit log (system-write only) never does. `canAccessChannel` with `operation:
 * 'thread'` still decides whether this caller may write in one.
 */
export function channelAllowsThreads(
  channel: Pick<ChannelAccessRecord, 'type' | 'is_audit_log'>,
): boolean {
  return !isOneToOne(channel) && channel.is_audit_log !== true;
}

/**
 * Decide whether `userId` may access (read / participate in) `channel`.
 *
 * - Non-members of the owning chapter are always denied, and so is a member
 *   whose roles carry neither `members:view` nor `*` (#5643), the floor every
 *   chat route and `can_read_chat_channel` apply.
 * - PRIVATE / DM / GROUP_DM: the user must be in the explicit `member_ids`
 *   list (no `*` bypass: no officer opens a member's private thread).
 * - PUBLIC / ROLE_GATED: who can see decides. `null` admits every member; a
 *   list admits a holder of any entry in it, or `*`. An empty list admits
 *   only `*`.
 * - Unknown channel type: denied (guarded default, never falls open).
 *
 * A write (`post`, `vote`, `thread`, `close`, `answer`) must also pass the
 * read, and is refused in an archived channel and in the audit log whatever
 * the caller holds. `modify` must pass the read, and nothing else here: in
 * the audit log, the change and the line decide it (`ChannelAccessService`).
 * Holding the Alumni role changes nothing here: until 2026-11-30 a hidden
 * rule let alumni post only in DMs and channels naming them, which no
 * setting showed, so a grad could read every open channel and post in none
 * (Paul picked "the channel's settings decide"). Then:
 *
 * - `thread` stops there: any reader may write in a message thread.
 * - `post` and `vote`: who can post decides, as who can see does for a read.
 *   A quote reply is a post, so whoever may post may quote (#3722).
 *   A private channel has a who-can-post list only if it was made read-only
 *   before #3722.
 */
export function canAccessChannel(input: ChannelAccessInput): boolean {
  const { channel, userId, isChapterMember, holder } = input;
  const operation: ChannelOperation = input.operation ?? 'read';

  if (!isChapterMember || !holder.holdsMembersView) return false;

  let canRead: boolean;
  if (MEMBER_LIST_TYPES.has(channel.type)) {
    canRead = (channel.member_ids ?? []).includes(userId);
  } else if (LIST_TYPES.has(channel.type)) {
    canRead = listAdmits(channel.who_can_see, holder);
  } else {
    canRead = false;
  }

  if (!canRead) return false;
  if (operation === 'read') return true;

  // Deleting, flagging or pinning adds no content, so nothing below decides
  // it: who may change which message is the caller's rule, and in the audit
  // log which change to which line (`auditLogAllowsChange`), which needs the
  // message this predicate never sees.
  if (operation === 'modify') return true;

  // The audit log (#3909) is system-write only. The audit mirror inserts its
  // rows directly and never comes through here, so refusing every caller,
  // the President's `*` included, leaves exactly the server writing in it.
  if (channel.is_audit_log) return false;

  // An archived channel (#348) is frozen: no further writes from anyone.
  // There is no "unarchive" flow, so there is no override either.
  if (channel.archived_at) return false;

  // A thread reply is open to every reader. The timeline of an announcement
  // stays with who can post; its threads do not.
  if (operation === 'thread') return true;

  // Who may close is the caller's rule (`PollService.close`), not the list's;
  // a form's answers are open to every reader.
  if (operation === 'close' || operation === 'answer') return true;

  // A DM or group DM has no who-can-post list. A private channel does only
  // when someone made it read-only before #3722 (migration 20261111233000).
  if (MEMBER_LIST_TYPES.has(channel.type) && channel.type !== 'PRIVATE') {
    return true;
  }
  return listAdmits(channel.who_can_post, holder);
}

/**
 * Whether every member of the chapter can read `channel`: a PUBLIC channel
 * with no who-can-see list (ROLE_GATED is exactly "has a list"), and not the
 * audit log. An album made from the photos of one that isn't is limited to
 * its readers (Photos, #6263). Its database twin is
 * `chat_channel_open_to_chapter` (migration `20261203105420`, #6465), which
 * the album reads and the trigger that hides a deleted closed channel's
 * albums call. Change both together. Which channels' photos an album can hold
 * is a different, wider rule (`canKeepPhotoAlbum`).
 */
export function isOpenToWholeChapter(
  channel: Pick<ChannelAccessRecord, 'type' | 'who_can_see' | 'is_audit_log'>,
): boolean {
  return (
    channel.type === 'PUBLIC' &&
    channel.who_can_see === null &&
    !channel.is_audit_log
  );
}

/**
 * What a channel is authorized for: a {@link ChannelOperation}, or `react`, an
 * emoji reaction. A reaction is a `read` to {@link canAccessChannel} (any
 * reader may react, even in a read-only channel), but a timeout refuses it as
 * it refuses a post (#6006).
 */
export type ChannelAccessOperation = ChannelOperation | 'react';

/**
 * The operations a chat timeout (#6006), a mute (#6334) or a stop between
 * chapters refuses (`spec/behavior/chat/README.md` § Timeouts, § Mutes):
 * anything that puts the member's words or reactions in a channel. A send, an
 * edit, an upload, a card or poll posted in a channel and a scheduled send are
 * `post`; a thread reply is `thread`. Votes, a form's answers and sign-ups
 * (`vote`, `answer`), closing one's own poll (`close`) and deleting one's own
 * message (`modify`) stay open: they add nothing anyone can be spammed with.
 */
export const TIMEOUT_REFUSES: ReadonlySet<string> =
  new Set<ChannelAccessOperation>(['post', 'thread', 'react']);

/**
 * Why someone with a place in a conversation between chapters may not do this
 * there, or null when they may. A place is the whole of the read rule, so a
 * read is never refused here.
 *
 * Changes to a message are named rather than a bare `modify`, because only a
 * delete exists here. Any other answers as if the channel weren't there, so
 * code nobody taught about these conversations refuses.
 *
 * `texts_left` isn't asked: an edit is a `post` too, and a text sent again after
 * a lost answer has to reach the message it already became.
 */
export function sharedChannelRefusal(
  channel: Pick<SharedChannel, 'type' | 'seat'>,
  operation: ChannelAccessOperation | ChatMessageChange,
  stopped: boolean,
): DomainError | null {
  switch (operation) {
    case 'read':
    case 'delete':
      return null;
    case 'vote':
    case 'answer':
    case 'close':
      return channel.seat.closed ? sharedChatRefusal('closed') : null;
    case 'post':
    case 'thread':
    case 'react':
      if (stopped) return sharedChatRefusal('stopped');
      if (channel.seat.closed) return sharedChatRefusal('closed');
      return operation !== 'react' &&
        channel.type === 'COUNCIL_ANNOUNCEMENTS' &&
        !channel.seat.council
        ? new NotAllowedError('Only the council posts here')
        : null;
    default:
      return new NotFoundError('Channel not found');
  }
}

/**
 * Whether a permission the caller holds in the chapter they speak for counts
 * in this channel. Between chapters it counts only for the council that owns
 * the channel: a chapter's President holds `*`, and could otherwise remove
 * every other chapter's messages. Two people's own has no owner, so nobody.
 */
export function chapterRunsChannel(
  channel: Pick<OpenedChannel, 'seat'>,
): boolean {
  return channel.seat ? channel.seat.council === true : true;
}

/**
 * When a message began for whoever reads it: a reply is read with its thread,
 * so it goes by the thread's first message. The database asks the same
 * (`can_read_chat_message`).
 */
export function messageBegan(
  message: { created_at: string },
  root: { created_at: string } | null | undefined,
): string {
  return root?.created_at ?? message.created_at;
}

/**
 * Whether what began then ({@link messageBegan}) is in a reader's view: all of
 * an ordinary channel, and of one between chapters what came since their place
 * in it did.
 */
export function channelShows(
  channel: { seat?: Pick<ChannelSeat, 'since'> },
  began: string,
): boolean {
  return readsSince(channel.seat?.since, began);
}

/** The same, for a reader whose own `since` is in hand. */
export function readsSince(
  since: string | null | undefined,
  began: string,
): boolean {
  return !since || Date.parse(began) >= Date.parse(since);
}
