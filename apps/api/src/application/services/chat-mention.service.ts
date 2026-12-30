import { nameBasedUuid } from '#domain/utils/name-based-uuid';
import { readShownNicknames } from './shown-nicknames';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CLASS_STANDINGS,
  classStanding,
  EVERYONE_MENTION_NAME,
  extractMentionTokens,
  foldMentionName,
  HERE_MENTION_NAME,
  isEveryoneRole,
  reservedMentionName,
  resolveMentions,
  resolveMentionTargets,
  chapterRoleHues,
  huesAfterRoles,
  sendMentionReading,
  withNicknameAliases,
  type MentionPick,
  type MentionRole,
  type MentionRolePick,
} from '@repo/validation';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import {
  SystemPermissions,
  SystemRoleKeys,
} from '#domain/constants/permissions';
import type {
  ChapterMemberIdentity,
  Member,
} from '#domain/entities/member.entity';
import type { Role, RoleTier } from '#domain/entities/role.entity';
import type {
  ChapterGroup,
  ChapterGroupMembership,
} from '#domain/entities/chapter-group.entity';
import {
  ROLE_TIER_REPOSITORY,
  type IRoleTierRepository,
} from '#domain/repositories/role-tier.repository.interface';
import {
  CHAPTER_GROUP_REPOSITORY,
  type IChapterGroupRepository,
} from '#domain/repositories/chapter-group.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import type { ChatMessage, SharedChannel } from '#domain/entities/chat.entity';
import { channelShows } from '#domain/utils/channel-access';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import { RbacService } from './rbac.service';
import {
  ChannelAccessService,
  type ChannelAccessFields,
} from './channel-access.service';
import { ChapterPresenceReader } from './chapter-presence-reader.service';
import { withMembers } from './chapter-group.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { runWithSharedReads } from '../../infrastructure/supabase/request-reads';

/**
 * A chapter role, tier or group as the mention picker and the resolver see
 * it. `role_id` is the tier's or group's id for those (#4076).
 */
export interface MentionRoleView extends MentionRole {
  kind: 'role' | 'tier' | 'group';
  /**
   * The id a role pick saves for this row (#7612) when it isn't `role_id`: a
   * class standing's (`@Sophomores`) is its class year's group id, a row that
   * lasts, where `role_id` ({@link standingMentionId}) changes every year.
   */
  pick_id?: string;
  color: string | null;
  /**
   * The role's own switch (`roles.mentionable`): whether any member may ping
   * it. `mentionable` is that, or the sender being able to ping any role.
   */
  open_to_all: boolean;
  /**
   * A group's kind (`pledge_class`, `class_year` or `major`), which the
   * picker names it by (#6317); absent on a role or tier.
   */
  group_kind?: ChapterGroup['kind'];
  /**
   * The colour its picker row wears (#6744): its own, else the one
   * `roleHues` derives over the chapter's roles, then its tiers and groups,
   * so every row reads apart. Null for `@everyone` and `@here`, which are no
   * one role. Display only: nothing derived is stored.
   */
  hue?: string | null;
  /** A role's tier's name, which its picker row names; null otherwise. */
  tier?: string | null;
}

/**
 * One row of `GET /v1/channels/mention-roles`: the picker's fields only, not
 * `open_to_all`. Shared by that route and `GET /v1/bootstrap` (#4709) so the
 * two answer alike.
 */
export function toMentionRoleEntry({
  role_id,
  kind,
  name,
  color,
  mentionable,
  group_kind,
  hue,
  tier,
  member_ids,
}: MentionRoleView): Pick<
  MentionRoleView,
  'role_id' | 'kind' | 'name' | 'color' | 'mentionable' | 'group_kind'
> & { hue: string | null; tier: string | null; member_count: number } {
  return {
    role_id,
    kind,
    name,
    color,
    mentionable,
    ...(group_kind ? { group_kind } : {}),
    hue: hue ?? null,
    tier: tier ?? null,
    member_count: member_ids.length,
  };
}

/**
 * Who a chat message `@`-mentions, and which roles a member may `@`.
 *
 * Its own service since roles became mentionable (2026-11-06, owner
 * direction "roles should be attable"): resolution needs the chapter's
 * roles and, for a role an officer switched off, the sender's permissions, and the
 * picker needs the same answer the resolver gives, so both read it here.
 *
 * The rule (`spec/behavior/chat/README.md` § Role mentions; owner direction
 * 2026-11-06, "anyone can ping any role by default. officers can change
 * defaults"): any member may `@` a role whose switch is on, which every role's
 * is until an officer turns it off. A role switched off can still be pinged by
 * a member who can manage channels or roles, the way Discord lets a moderator
 * ping a role that is not mentionable.
 */
@Injectable()
export class ChatMentionService {
  private readonly logger = new Logger(ChatMentionService.name);

  constructor(
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: IUserRepository,
    private readonly rbac: RbacService,
    private readonly presence: ChapterPresenceReader,
    @Inject(ROLE_TIER_REPOSITORY)
    private readonly tierRepo: IRoleTierRepository,
    @Inject(CHAPTER_GROUP_REPOSITORY)
    private readonly groupRepo: IChapterGroupRepository,
    /** Who can read a channel, for the mentions it offers and stores (#6783). */
    private readonly channelAccess: ChannelAccessService,
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
  ) {}

  /**
   * `ids` less the members who can't read `channel` (#6783): a mention of
   * one reaches nobody, since the push worker notifies only readers by the
   * same rule (`readersOf`), so it isn't stored: no badge or highlight, and
   * on a surface that reads chips against the roster the name draws as plain
   * text (one with no roster still chips every token, #6794).
   *
   * Narrowed after the chapter-wide resolve, not before it, so `@Jane`
   * still means the same member in every channel and a Jane who can't read
   * this one is never swapped for another.
   *
   * A failed read keeps `ids`: a stored mention of a non-reader is inert
   * (the push worker drops them by the same rule), and losing every ping of
   * a message to a blip is worse than a highlight nobody can see.
   */
  private async onlyReaders(
    chapterId: string,
    channel: ChannelAccessFields,
    ids: string[],
    candidates?: readonly ChapterMemberIdentity[],
  ): Promise<string[]> {
    if (ids.length === 0) return ids;
    try {
      const roster =
        candidates && candidates.length > 0
          ? () => Promise.resolve(toRosterRows(chapterId, candidates))
          : undefined;
      const readers =
        (
          await (roster
            ? this.channelAccess.readersOf(chapterId, [channel], roster)
            : this.channelAccess.readersOf(chapterId, [channel]))
        ).get(channel.id) ?? new Set<string>();
      return ids.filter((id) => readers.has(id));
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'chat-mention-readers-read',
        message: `Failed to read who can read the channel for mentions in chapter ${chapterId}; keeping the chapter-wide mentions`,
        error,
      });
      return ids;
    }
  }

  /**
   * The chapter's tiers and groups with who is in each (#4076), for the
   * resolver and the picker. A failed read costs only those mentions, as a
   * failed roles read costs only the role ones.
   */
  private async readSets(chapterId: string): Promise<MentionSets> {
    const lost = (site: string, what: string) => (error: unknown) => {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site,
        message: `Failed to read ${what} for mentions in chapter ${chapterId}; resolving without them`,
        error,
      });
      return null;
    };
    const [tiers, groups] = await Promise.all([
      this.tierRepo
        .findByChapter(chapterId)
        .catch(lost('chat-mention-tiers-read', 'tiers')),
      Promise.all([
        this.groupRepo.findByChapter(chapterId),
        this.groupRepo.findMemberships(chapterId),
      ]).catch(lost('chat-mention-groups-read', 'groups')),
    ]);
    return {
      tiers: tiers ?? [],
      groups: groups?.[0] ?? [],
      memberships: groups?.[1] ?? [],
    };
  }

  /**
   * Every `users.id` that `content` mentions, resolved against the sender's
   * chapter (members by name, and roles by their whole name), then narrowed
   * to the members who can read `channel` (#6783).
   *
   * Names resolve against the chapter roster, which keeps `@name` meaning the
   * same member in every channel, which is what a member typing it expects.
   * Only then are the ones who can't read the channel dropped
   * ({@link onlyReaders}): the push worker would never notify them, so
   * storing them only drew a mention the sender believed had landed.
   *
   * Failure is swallowed: a directory lookup that errors must not take the
   * send down with it. The message lands with no mentions, which costs a
   * highlight and a push tier, not the message.
   *
   * `rolePicks` are the roles, tiers and groups the body reached by name
   * (#7612), stored as `metadata.role_picks`. They are not narrowed to the
   * channel: the text names the set whoever of it can read.
   */
  async resolveForSend(
    chapterId: string,
    senderId: string,
    content: string,
    channel: ChannelAccessFields,
    replyTo: ReplyTarget | null = null,
    picks: readonly MentionPick[] = [],
  ): Promise<ResolvedMentions> {
    return runWithSharedReads(async () => {
      const body = await this.resolveBody(
        chapterId,
        senderId,
        content,
        'read',
        picks,
      );
      return {
        mentions: await this.onlyReaders(
          chapterId,
          channel,
          withMention(body.mentions, replyPingTarget(senderId, replyTo)),
          body.candidates,
        ),
        rolePicks: body.rolePicks,
      };
    });
  }

  /**
   * The mentions of an edited message: its new body resolved as a send's is,
   * plus the reply ping exactly as the send stored it (#3844). The ping is
   * kept, not re-decided: the reply still quotes its author, so a later
   * deletion of the quoted message must not take it off their badge, and a
   * reply sent without one (before replies pinged) must not gain one, unheard,
   * on its first edit.
   *
   * `quotedAuthorId` is `undefined` when the quoted message could not be read.
   * Then every previous mention is kept: an edit cannot tell the ping apart,
   * and losing it to a read blip is worse than keeping a name the edit removed.
   *
   * `@here` is not re-read on an edit: it keeps the members the previous
   * body's `@here` reached, so an edit never pings someone who came online
   * since, and one that adds `@here` pings nobody new, as on Discord.
   *
   * `picks` are the members picked into the previous body and the new one
   * (#3835), each read with its own.
   *
   * The new body's mentions are narrowed to who can read `channel` as a
   * send's are (#6783); what is kept from the send (the reply ping, or every
   * previous mention after a failed read) is kept as stored.
   */
  async resolveForEdit(
    chapterId: string,
    senderId: string,
    channel: ChannelAccessFields,
    content: string,
    previousMentions: readonly string[],
    quotedAuthorId: string | null | undefined,
    previousContent: string = '',
    picks: EditPicks = { previous: [], next: [] },
  ): Promise<ResolvedMentions> {
    return runWithSharedReads(async () => {
      const resolved = await this.resolveBody(
        chapterId,
        senderId,
        content,
        { previousContent, previousMentions, previousPicks: picks.previous },
        picks.next,
      );
      const body = await this.onlyReaders(
        chapterId,
        channel,
        resolved.mentions,
        resolved.candidates,
      );
      // The new body's role picks (#7612), as a send's: the earlier ones are
      // replaced, never merged, as member picks are.
      const rolePicks = resolved.rolePicks;
      if (quotedAuthorId === undefined) {
        return {
          mentions: previousMentions.reduce(withMention, body),
          rolePicks,
        };
      }
      return {
        mentions: withMention(
          body,
          quotedAuthorId && previousMentions.includes(quotedAuthorId)
            ? quotedAuthorId
            : null,
        ),
        rolePicks,
      };
    });
  }

  /**
   * {@link resolveForSend} for a conversation between chapters. A name means
   * someone who reads the message there, whichever chapter they are from. It
   * has no roles of its own, so `@everyone`, `@here` and a role name reach
   * nobody.
   */
  async resolveForSharedSend(
    channel: SharedChannel,
    senderId: string,
    content: string,
    replyTo: ReplyTarget | null,
    picks: readonly MentionPick[],
    threadRoot: { created_at: string } | null,
  ): Promise<ResolvedMentions> {
    const found = await this.resolveShared(
      channel,
      content,
      picks,
      replyPingTarget(senderId, replyTo),
      () => Promise.resolve(threadRoot?.created_at ?? null),
    );
    return { mentions: found ?? [], rolePicks: [] };
  }

  /**
   * {@link resolveForEdit} for a conversation between chapters, by
   * {@link resolveForSharedSend}'s names. A failed read keeps the stored
   * mentions, since an edit must not take a mention off anyone's badge.
   */
  async resolveForSharedEdit(
    channel: SharedChannel,
    content: string,
    previousMentions: readonly string[],
    quotedAuthorId: string | null | undefined,
    picks: readonly MentionPick[],
    began: () => Promise<string>,
  ): Promise<ResolvedMentions> {
    const found = await this.resolveShared(
      channel,
      content,
      picks,
      null,
      began,
    );
    const kept =
      found === null || quotedAuthorId === undefined
        ? previousMentions
        : previousMentions.filter((id) => id === quotedAuthorId);
    return { mentions: kept.reduce(withMention, found ?? []), rolePicks: [] };
  }

  /**
   * Who `content` names among the people shown in `channel` from `began`, and
   * `pinged` when they are one of them. Null when that couldn't be read. Shown
   * and not reading: everyone sees which names became mentions, and one that
   * never does would tell them that person never reads the group.
   */
  private async resolveShared(
    channel: SharedChannel,
    content: string,
    picks: readonly MentionPick[],
    pinged: string | null,
    began: () => Promise<string | null>,
  ): Promise<string[] | null> {
    const named = extractMentionTokens(content).length > 0;
    if (!named && !pinged) return [];
    try {
      const [shown, from] = await Promise.all([
        this.shared.findShownPeople(channel.id),
        began(),
      ]);
      const ids = shown
        .filter((person) => !from || channelShows({ seat: person }, from))
        .map((person) => person.user_id);
      const people = named
        ? await this.userRepo.findDisplayIdentitiesByIds(ids)
        : [];
      return withMention(
        resolveMentions(
          content,
          people.map(({ id, display_name }) => ({ user_id: id, display_name })),
          [],
          picks,
        ),
        pinged && ids.includes(pinged) ? pinged : null,
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'chat-mention-shared-resolve',
        message: `Failed to resolve mentions in channel ${channel.id} between chapters`,
        error,
      });
      return null;
    }
  }

  /**
   * `here` says who `@here` may reach: `'read'` reads who is online now (a
   * send), and an edit's previous body and mentions say who it reached then
   * ({@link reachedByHere}).
   */
  private async resolveBody(
    chapterId: string,
    senderId: string,
    content: string,
    here: HereSource,
    picks: readonly MentionPick[] = [],
  ): Promise<ResolvedBody> {
    // Parse before querying. `content.includes('@')` admits every email
    // address, every `@here`, and every `user@host` in a pasted log, all of
    // which used to buy a full roster fetch on the send hot path. The parser
    // is the same one that resolves the tokens a moment later, so "has a
    // token" and "resolves a token" cannot disagree about what an `@` means.
    const tokens = extractMentionTokens(content);
    if (tokens.length === 0) return nothingResolved();

    try {
      // `user_id, display_name, role_ids` only: see
      // `findChapterMemberIdentities`. Roles in parallel, since a token can
      // name either. A failed roles read costs only the role mentions: member
      // mentions resolved before roles existed, and still do without them.
      const [candidates, sets, roles, nicknames] = await Promise.all([
        this.memberRepo.findChapterMemberIdentities(chapterId),
        this.readSets(chapterId),
        this.rbac.findByChapter(chapterId).catch((error: unknown) => {
          // Only the role mentions are lost, and the member ones still
          // land: `warning` (#4096).
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'chat-mention-roles-read',
            message: `Failed to read roles for mentions in chapter ${chapterId}; resolving members only`,
            error,
          });
          return [];
        }),
        // A member's nickname names them too (#8231); a failed read costs
        // only the nicknames.
        readShownNicknames(this.memberRepo, this.logger, chapterId),
      ]);
      if (candidates.length === 0) return nothingResolved();

      const views = mentionRoleViews(roles, candidates, sets);
      // Names to resolve tokens against: the roster plus each nickname as a
      // second name for its member. Role membership and `@here` read the
      // plain roster above.
      const nameable = withNicknameAliases(candidates, nicknames);
      // The sender's permissions cost two more reads, so they are fetched only
      // when a token names a role that is switched off, the one case they decide.
      // Re-read as the resolver will (`sendMentionReading`), now that the
      // names holding a space are known: a switched-off "Vice President" is
      // named by `@Vice President`, which the bare read above saw as `@Vice`.
      const named = new Set(
        extractMentionTokens(
          content,
          sendMentionReading(nameable, views, picks),
        ).map(foldMentionName),
      );
      const needsOfficer = views.some(
        (view) => !view.open_to_all && named.has(foldMentionName(view.name)),
      );
      const officer = needsOfficer
        ? canPingAnyRole(
            await this.rbac.getEffectivePermissions(chapterId, senderId),
          )
        : false;
      const allowed = views.map((view) => withMentionable(view, officer));

      // Who `@here` reaches is worked out only once the sender may use it:
      // reading who is online is a join on the chapter's presence topic, the
      // costliest read here, and neither an ordinary send nor a member's
      // `@here` that reaches nobody should wait on it.
      const hereView = allowed.find((view) => view.name === HERE_MENTION_NAME);
      if (
        hereView?.mentionable &&
        tokens.some((token) => foldMentionName(token) === HERE_MENTION_NAME)
      ) {
        // On a send the sender is always among who their own `@here`
        // reaches: they are here, sending it, whatever the presence read says
        // (Paul, 2026-11-13: "that should ping me too"). It lights their own
        // row and nothing else: the push, the unread badge and catch-up all
        // skip a sender's own message. An edit keeps what the send stored.
        hereView.member_ids =
          here === 'read'
            ? withSender(
                [...((await this.presence.onlineUserIds(chapterId)) ?? [])],
                senderId,
              )
            : reachedByHere(here, candidates, allowed);
      }

      const resolved = resolveMentionTargets(content, nameable, allowed, picks);
      const pickIds = new Map(
        allowed.flatMap((view) =>
          view.pick_id ? [[view.role_id, view.pick_id] as const] : [],
        ),
      );
      return {
        mentions: resolved.mentions,
        rolePicks: resolved.rolePicks.map((pick) => ({
          ...pick,
          id: pickIds.get(pick.id) ?? pick.id,
        })),
        candidates,
      };
    } catch (error) {
      // `error`: the message still sends, but everyone it named goes
      // unpinged and is never pinged later, so a fault here (a broken query,
      // a schema the code no longer matches) silently breaks every mention
      // in the chapter (#4096).
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'chat-mention-resolve',
        message: `Failed to resolve mentions in chapter ${chapterId}; sending without them`,
        error,
      });
      return nothingResolved();
    }
  }

  /**
   * Loads `ChapterMemberIdentity` rows for `listMentionRoles`.
   *
   * By default (`useSharedRoster = false`), runs the single joined
   * `findChapterMemberIdentities` query so standalone callers (such as
   * `GET /v1/channels/mention-roles` with or without `channel_id`) do not pay an extra sequential
   * round trip (`members` then `users`).
   *
   * When a caller that already reads the chapter roster in the same
   * `runWithSharedReads` scope (`BootstrapService.load`,
   * `ChatChannelOpenService.open`) explicitly passes `useSharedRoster: true`,
   * builds the rows from the shared `findByChapter` and
   * `findDisplayIdentitiesByIds` reads instead.
   *
   * Matches `SupabaseMemberRepository.findChapterMemberIdentities` semantics:
   * drops any member whose user row is missing or has a non-string
   * `display_name`, and narrows `role_ids` to string entries.
   */
  private async loadChapterMemberIdentities(
    chapterId: string,
    useSharedRoster = false,
  ): Promise<ChapterMemberIdentity[]> {
    if (!useSharedRoster) {
      return this.memberRepo.findChapterMemberIdentities(chapterId);
    }
    const members = await this.memberRepo.findByChapter(chapterId);
    if (!members.length) return [];
    const userIds = [
      ...new Set(
        members
          .map((member) => member.user_id)
          .filter((id): id is string => typeof id === 'string'),
      ),
    ];
    if (!userIds.length) return [];
    const users = await this.userRepo.findDisplayIdentitiesByIds(userIds);
    const byId = new Map(users.map((user) => [user.id, user]));
    const identities: ChapterMemberIdentity[] = [];
    for (const member of members) {
      if (typeof member.user_id !== 'string') continue;
      const user = byId.get(member.user_id);
      if (typeof user?.display_name !== 'string') continue;
      const roleIds = Array.isArray(member.role_ids)
        ? member.role_ids.filter((id): id is string => typeof id === 'string')
        : [];
      identities.push({
        user_id: user.id ?? member.user_id,
        display_name: user.display_name,
        role_ids: roleIds,
      });
    }
    return identities;
  }

  /**
   * Like {@link listMentionRoles}, inside a fresh {@link runWithSharedReads}
   * scope for standalone callers (`GET /v1/channels/mention-roles`) that do not
   * already run inside one.
   *
   * Do not open `runWithSharedReads` inside `listMentionRoles` itself: callers
   * that already hold a scope (`ChatChannelOpenService.open`,
   * `BootstrapService.load`) would get a nested empty map and stop sharing the
   * chapter roster and roles with their sibling reads.
   */
  listMentionRolesScoped(
    chapterId: string,
    userId: string,
    channelId?: string,
  ): Promise<MentionRoleView[]> {
    return runWithSharedReads(() =>
      this.listMentionRoles(chapterId, userId, channelId),
    );
  }

  /**
   * The chapter's roles as `userId`'s mention picker offers them, in the
   * chapter's role order, then its tiers and groups (#4076): each with whether
   * this member may ping it. One nobody holds is left out, since it would
   * reach nobody.
   *
   * With `channelId` (#6765), the picker of that channel: the caller must be
   * able to read it (403/404 as every channel read), and each row holds only
   * the members who can read it, by the rule the push worker notifies by, so
   * in a channel everyone reads the count is the chapter-wide one. The caller
   * stays in the count as they do chapter-wide (#6765's "in a public channel
   * the count is unchanged"). A row that then holds nobody is left out as an
   * empty one is; `@everyone`'s never is, since it holds the caller, who reads
   * the channel, and the clients hang `@here` off it (`withHereMention`).
   */
  async listMentionRoles(
    chapterId: string,
    userId: string,
    channelId?: string,
    options?: { useSharedRoster?: boolean },
  ): Promise<MentionRoleView[]> {
    const channel = channelId
      ? await this.channelAccess.assertChannelAccess(
          channelId,
          chapterId,
          userId,
          'read',
        )
      : null;
    const candidatesPromise = this.loadChapterMemberIdentities(
      chapterId,
      options?.useSharedRoster === true,
    );
    const [candidates, roles, permissions, sets, readers] = await Promise.all([
      candidatesPromise,
      this.rbac.findByChapter(chapterId),
      this.rbac.getEffectivePermissions(chapterId, userId),
      this.readSets(chapterId),
      channel
        ? this.channelAccess
            .readersOf(chapterId, [channel], () =>
              candidatesPromise.then((identities) =>
                toRosterRows(chapterId, identities),
              ),
            )
            .then((map) => map.get(channel.id) ?? new Set<string>())
        : null,
    ]);
    const officer = canPingAnyRole(permissions);
    // `@here` holds nobody here, so it is left out with the empty roles: it
    // is no role, and the clients add its row after `@everyone`'s
    // (`withHereMention`), which is the switch it follows.
    return mentionRoleViews(roles, candidates, sets)
      .map((view) =>
        readers
          ? {
              ...view,
              member_ids: view.member_ids.filter((id) => readers.has(id)),
            }
          : view,
      )
      .filter((view) => view.member_ids.length > 0)
      .map((view) => withMentionable(view, officer));
  }
}

/**
 * What a body's `@`s resolved to: the members it pings, and the roles, tiers
 * and groups it reached by name, by id (#7612, `metadata.role_picks`).
 */
export interface ResolvedMentions {
  mentions: string[];
  rolePicks: MentionRolePick[];
}

interface ResolvedBody extends ResolvedMentions {
  candidates?: readonly ChapterMemberIdentity[];
}

function toRosterRows(
  chapterId: string,
  identities: readonly ChapterMemberIdentity[],
): Array<Pick<Member, 'chapter_id' | 'user_id' | 'role_ids'>> {
  return identities.map(({ user_id, role_ids }) => ({
    chapter_id: chapterId,
    user_id,
    role_ids,
  }));
}

/** A fresh empty resolve, so no caller shares (and can grow) another's lists. */
function nothingResolved(): ResolvedBody {
  return { mentions: [], rolePicks: [] };
}

/** `ids` with `senderId` last, once. */
function withSender(ids: string[], senderId: string): string[] {
  return ids.includes(senderId) ? ids : [...ids, senderId];
}

/** Where `@here`'s members come from: read now (a send), or an edit's earlier body. */
type HereSource =
  | 'read'
  | {
      previousContent: string;
      previousMentions: readonly string[];
      /** The picks the earlier body was read with (#3835). */
      previousPicks?: readonly MentionPick[];
    };

/** An edit's picks: the ones its earlier body was read with, and the new body's. */
export interface EditPicks {
  previous: readonly MentionPick[];
  next: readonly MentionPick[];
}

/**
 * The members an edited message's earlier `@here` reached: its mentions less
 * the ones its body names otherwise, by name or role. None when the earlier
 * body had no `@here`, so an edit that adds it reaches nobody new. A member
 * both named and reached by `@here` counts as named, so editing their name
 * out takes the mention away, as editing out any name does.
 */
function reachedByHere(
  edit: Exclude<HereSource, 'read'>,
  candidates: readonly ChapterMemberIdentity[],
  views: readonly MentionRoleView[],
): string[] {
  const hadHere = extractMentionTokens(edit.previousContent).some(
    (token) => foldMentionName(token) === HERE_MENTION_NAME,
  );
  if (!hadHere) return [];
  const named = new Set(
    resolveMentions(
      edit.previousContent,
      candidates,
      views.filter((view) => view.name !== HERE_MENTION_NAME),
      edit.previousPicks ?? [],
    ),
  );
  return edit.previousMentions.filter((id) => !named.has(id));
}

/** The parts of a quoted message the reply ping reads. */
export type ReplyTarget = Pick<ChatMessage, 'sender_id' | 'is_deleted'>;

/**
 * Who a reply pings: the author of the message it quotes, or `null` (#3844,
 * `spec/behavior/chat/README.md` § Mentions). A reply counts as an @mention of
 * them, as Discord's replies do by default, so it rides `mentions` and the
 * push, the `@ N` badge, the highlight and the notification row all follow,
 * once however many ways the author got in.
 *
 * Nobody for a reply to yourself, to a deleted message, or to a row with no
 * linked member (an imported row nobody claimed) or the system actor's.
 *
 * **No block check, on purpose**, as a typed @mention has none. `mentions`
 * reaches the replier, so dropping the author for a block would tell them they
 * had been blocked (`§ Report and block`: nothing may become an oracle for
 * it). Blocks are applied where the ping is delivered instead: the push worker
 * drops a recipient who blocked the sender, and the unread counts skip a
 * blocked member's messages.
 */
function replyPingTarget(
  senderId: string,
  replyTo: ReplyTarget | null,
): string | null {
  const authorId = replyTo?.sender_id ?? null;
  if (
    !authorId ||
    authorId === senderId ||
    authorId === SYSTEM_SENDER_ID ||
    replyTo?.is_deleted
  ) {
    return null;
  }
  return authorId;
}

/** `ids` plus `id`, once. */
function withMention(ids: string[], id: string | null): string[] {
  return id && !ids.includes(id) ? [...ids, id] : ids;
}

/** Whether a member may ping a role whose switch is off. */
export function canPingAnyRole(permissions: readonly string[]): boolean {
  return (
    permissions.includes(SystemPermissions.WILDCARD) ||
    permissions.includes(SystemPermissions.CHANNELS_MANAGE) ||
    permissions.includes(SystemPermissions.ROLES_MANAGE)
  );
}

/**
 * Every role of the chapter with its holders, in role order, and its own
 * switch, then `@here`. `mentionable` is left for the caller to set, since it
 * depends on who is sending.
 *
 * `@here` (2026-11-12) holds nobody yet: `resolveBody` fills it with the
 * members online once the sender may use it. It follows the Everyone role's
 * switch, as Discord's one permission covers `@everyone` and `@here`, and is
 * officers-only where a chapter has no Everyone role. With no roles read at
 * all (a failed read) there is no `@here`, so the token reaches nobody without
 * asking for the sender's permissions, which would fail the same way. A role
 * an older chapter named "Here" before the name was reserved is left out, so
 * the token means one thing.
 */
export function mentionRoleViews(
  roles: readonly Role[],
  members: readonly ChapterMemberIdentity[],
  sets: Partial<MentionSets> = {},
): MentionRoleView[] {
  const holders = new Map<string, string[]>();
  for (const member of members) {
    for (const roleId of member.role_ids) {
      const list = holders.get(roleId);
      if (list) list.push(member.user_id);
      else holders.set(roleId, [member.user_id]);
    }
  }
  const views: MentionRoleView[] = [...roles]
    .filter(
      (role) =>
        isEveryoneRole(role) ||
        reservedMentionName(role.name) !== HERE_MENTION_NAME,
    )
    .sort((a, b) => a.display_order - b.display_order)
    .map((role) => {
      // The Everyone role is `@everyone` (#4191): it reaches every member of
      // the chapter, not only the members whose rows hold it, and it is named
      // as Discord writes it. Whether the sender may use it is still the
      // role's own switch: on by default, and a chapter may turn it off (#7107).
      const everyone = isEveryoneRole(role);
      const memberIds = everyone
        ? members.map((member) => member.user_id)
        : (holders.get(role.id) ?? []);
      return {
        role_id: role.id,
        kind: 'role' as const,
        name: everyone ? EVERYONE_MENTION_NAME : role.name,
        color: role.color,
        member_ids: memberIds,
        // A row read before the column existed has no value: on, its default.
        open_to_all: role.mentionable !== false,
        mentionable: false,
      };
    });
  views.push(
    ...mentionTierViews(sets.tiers ?? [], roles, holders),
    ...mentionGroupViews(
      sets.groups ?? [],
      sets.memberships ?? [],
      // With no roles read (a failed read), what a major or a standing gives
      // way to isn't known, so neither is offered: a chapter's own "Seniors"
      // role must not hand its pings to the class for one failed read.
      roles.length > 0
        ? namesAutomaticGroupsGiveWayTo(roles, members, sets)
        : null,
    ),
  );
  paintRows(views, roles, sets.tiers ?? []);
  if (roles.length === 0) return views;
  const everyone = roles.find(isEveryoneRole);
  views.push({
    role_id: everyone?.id ?? HERE_MENTION_NAME,
    kind: 'role',
    name: HERE_MENTION_NAME,
    color: null,
    member_ids: [],
    open_to_all: everyone ? everyone.mentionable !== false : false,
    mentionable: false,
  });
  return views;
}

/**
 * Each row's `hue` and a role row's `tier` (#6744). A role's hue is
 * `chapterRoleHues`, the rule the Roles list paints with, so a role wears one
 * colour on both. Tiers and groups then take hues the roles don't wear
 * (`huesAfterRoles`), without moving any role's. `@everyone` stays neutral:
 * it is the whole chapter, not one role.
 */
function paintRows(
  views: MentionRoleView[],
  roles: readonly Role[],
  tiers: readonly RoleTier[],
): void {
  const roleHueMap = chapterRoleHues(roles, tiers);
  const otherHues = huesAfterRoles(
    roleHueMap,
    views
      .filter((view) => view.kind !== 'role')
      .map((view) => ({ id: view.role_id, color: view.color })),
  );
  const tierNames = new Map(tiers.map((tier) => [tier.id, tier.name]));
  const tierOf = new Map(roles.map((role) => [role.id, role.tier_id]));
  for (const view of views) {
    const everyone =
      view.kind === 'role' && view.name === EVERYONE_MENTION_NAME;
    view.hue = everyone
      ? null
      : ((view.kind === 'role'
          ? roleHueMap.get(view.role_id)
          : otherHues.get(view.role_id)) ?? null);
    const tierId = view.kind === 'role' ? tierOf.get(view.role_id) : null;
    view.tier = tierId ? (tierNames.get(tierId) ?? null) : null;
  }
}

/** The chapter's tiers and groups, with who is in each group (#4076). */
export interface MentionSets {
  tiers: readonly RoleTier[];
  groups: readonly ChapterGroup[];
  memberships: readonly ChapterGroupMembership[];
}

/** A tier or group whose name reads as `@everyone` or `@here` is no target. */
function nameIsFree(name: string): boolean {
  return reservedMentionName(name) === null;
}

/**
 * Each tier as a mention (#4076, Paul 2026-11-11: "that tier name is
 * pingable"): it reaches every member holding a role in it, the hidden
 * Everyone role included (its holders are the tier's members as much as
 * anyone's), so a member whose role leaves the tier stops getting it. In tier
 * order, highest first, with the tier's own switch.
 *
 * A tier holding the Everyone role, or since #5802 the Actives role (the old
 * Everyone row), reaches nearly the whole chapter, so it is `@everyone` under
 * another name: it also follows that role's switch (#4191; on by default since
 * #7107), or `@Members` would let any member ping everyone after a chapter
 * closed `@everyone`.
 */
function mentionTierViews(
  tiers: readonly RoleTier[],
  roles: readonly Role[],
  holders: ReadonlyMap<string, readonly string[]>,
): MentionRoleView[] {
  return [...tiers]
    .filter((tier) => nameIsFree(tier.name))
    .sort((a, b) => a.position - b.position)
    .map((tier) => {
      const inTier = roles.filter((role) => role.tier_id === tier.id);
      const everyone = inTier.find(
        (role) =>
          isEveryoneRole(role) || role.system_key === SystemRoleKeys.MEMBER,
      );
      return {
        role_id: tier.id,
        kind: 'tier' as const,
        name: tier.name,
        color: null,
        member_ids: [
          ...new Set(inTier.flatMap((role) => holders.get(role.id) ?? [])),
        ],
        open_to_all:
          tier.mentionable !== false &&
          (!everyone || everyone.mentionable !== false),
        mentionable: false,
      };
    });
}

/**
 * The names, folded as a mention folds them, that a major's group and a
 * class year's standing give way to (#5778, #5786): every role, tier and other kind of group of the chapter, and
 * every member's name and first name. A member types their own major, so
 * without this anyone could join an officer role's pings by saving its name
 * ("Exec Board"), or take a hand-typed `@Art` from a member named Art. A
 * major named like one of these isn't a mention target; its group still
 * lists, and the other set keeps the name.
 */
function namesAutomaticGroupsGiveWayTo(
  roles: readonly Role[],
  members: readonly ChapterMemberIdentity[],
  sets: Partial<MentionSets>,
): ReadonlySet<string> {
  const names = [
    ...roles.map((role) => role.name),
    ...(sets.tiers ?? []).map((tier) => tier.name),
    ...(sets.groups ?? [])
      .filter((group) => group.kind !== 'major')
      .map((group) => group.name),
    ...members.flatMap((member) => {
      const name = member.display_name;
      return [name, name.trim().split(/\s+/)[0] ?? ''];
    }),
  ];
  return new Set(names.map(foldMentionName).filter((name) => name.length > 0));
}

/**
 * The id a class year's standing row carries (#5786): a name-based UUID
 * (RFC 4122 version 5) of the group's id and the standing, so it is still a
 * UUID, as `MentionRoleDto.role_id` promises, the same on every read, and
 * never the group's own. Nothing looks it up; a picker only keys rows by it.
 */
export function standingMentionId(groupId: string, standing: string): string {
  return nameBasedUuid(`frapp:class-standing:${groupId}:${standing}`);
}

/** The class standings (#5786), folded as a mention folds a name. */
const STANDING_NAMES: ReadonlySet<string> = new Set(
  CLASS_STANDINGS.map(foldMentionName),
);

/**
 * Each group as a mention (#4076): it reaches the group's members now, as
 * `chapter_group_memberships` reads them, with the group's own switch.
 * Pledge classes, class years and majors (manual groups are gone, #6290). A major
 * named like a role, tier, other group, member or class standing is left out
 * ({@link namesAutomaticGroupsGiveWayTo}).
 *
 * A class year with a standing also goes by it (#5786): in 2026-27,
 * `@Sophomores` is listed just before `@Class of 2029`, reaching the same
 * members with the same switch. It has its own id
 * ({@link standingMentionId}), so a picker keying rows by id, as every
 * installed build does, never sees two rows share one. The
 * standing gives way as a major does: while the chapter has a role, tier,
 * other group or member by that name, the name is theirs alone, so a
 * chapter's own "Sophomores" role keeps meaning what it did until an officer
 * deletes it.
 *
 * `taken` is `null` when the chapter's roles couldn't be read: then no major
 * or standing is offered, since what it would give way to isn't known.
 */
function mentionGroupViews(
  groups: readonly ChapterGroup[],
  memberships: readonly ChapterGroupMembership[],
  taken: ReadonlySet<string> | null = new Set(),
  now: Date = new Date(),
): MentionRoleView[] {
  return (
    withMembers(
      groups.filter(
        (group) =>
          nameIsFree(group.name) &&
          !(
            group.kind === 'major' &&
            (!taken ||
              taken.has(foldMentionName(group.name)) ||
              // A major named "Seniors" must not join `@Seniors` (#5786).
              STANDING_NAMES.has(foldMentionName(group.name)))
          ),
      ),
      memberships,
    )
      // A group nobody is in (a class not yet given members) is left out.
      .filter((group) => group.member_ids.length > 0)
      .flatMap((group) => {
        const view = {
          role_id: group.id,
          kind: 'group' as const,
          group_kind: group.kind,
          name: group.name,
          color: group.color,
          member_ids: group.member_ids,
          open_to_all: group.mentionable !== false,
          mentionable: false,
        };
        const standing =
          group.kind === 'class_year'
            ? classStanding(group.class_year, now)
            : null;
        return standing && taken && !taken.has(foldMentionName(standing))
          ? [
              {
                ...view,
                role_id: standingMentionId(group.id, standing),
                pick_id: group.id,
                name: standing,
              },
              view,
            ]
          : [view];
      })
  );
}

function withMentionable(
  view: MentionRoleView,
  officer: boolean,
): MentionRoleView {
  return { ...view, mentionable: officer || view.open_to_all };
}
