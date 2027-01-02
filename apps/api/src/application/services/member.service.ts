import { Inject, Injectable, Logger } from '@nestjs/common';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import { CHAT_CHANNEL_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatChannelRepository } from '#domain/repositories/chat.repository.interface';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import type { IChatMuteRepository } from '#domain/repositories/chat-mute.repository.interface';
import type { ChatMute } from '#domain/entities/chat-mute.entity';
import { ChatAttachmentService } from './chat-attachment.service';
import { ChannelAccessService } from './channel-access.service';
import { ChannelCacheService } from './channel-cache.service';
import {
  baseRoleIds,
  permissionsNotGivable,
  ROLE_ASSIGN_OUT_OF_REACH_CODE,
  ROLE_ASSIGN_PERMISSION_NOT_HELD_CODE,
  rolesAfterSave,
  tierPositionsOf,
  topRoleColor,
  officeTitle,
  otherEmails,
  preferredEmail,
  NICKNAME_COPY,
  nicknameProblem,
  nicknamesOf,
  sameName,
  tidyNickname,
} from '@repo/validation';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { Member } from '#domain/entities/member.entity';
import { Role } from '#domain/entities/role.entity';
import { flattenPermissionSets } from '#domain/utils/permissions';
import { errorCodeOf, errorMessageOf } from '#domain/utils/error-code';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  canAssignRoleOnMemberAt,
  holderRank,
  roleRank,
} from '#domain/utils/role-rank';
import type {
  User,
  UserProfileCorrection,
  UserSharedBirthday,
} from '#domain/entities/user.entity';
import {
  SystemPermissions,
  SystemRoleKeys,
} from '#domain/constants/permissions';
import { CustomFieldService } from './custom-field.service';
import { RoleEmailService } from './role-email.service';
import { RbacService, type RankContext } from './rbac.service';
import {
  chatTimeoutBlock,
  memberHoldsWildcard,
  rankBlock,
  rankContextOrSkip,
} from './member-rank';
import {
  stateOf as chatTimeoutStateOf,
  withoutChatTimeout,
} from './chat-timeout.service';
import { ChapterAuditLogService } from './chapter-audit-log.service';
import { ProfilePhotoUrlService } from './profile-photo-url.service';
import { allowedVisibilities } from './custom-field-visibility';
import type { MemberCustomFieldValue } from '#domain/entities/chapter-custom-field.entity';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import {
  PROFILES_BUCKET,
  profileFolderPrefix,
} from '#domain/constants/storage';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
  isRefusal,
  type Refusal,
} from '#domain/errors/domain-error';

export interface AlumniFilter {
  graduation_year?: number;
  city?: string;
  company?: string;
}

/** The caller's own nickname in their chapter, and whether it may have one (#8231). */
export interface OwnNickname {
  nickname: string | null;
  enabled: boolean;
}

export interface MemberProfile {
  id: string;
  user_id: string;
  chapter_id: string;
  role_ids: string[];
  custom_role_ids: string[];
  has_completed_onboarding: boolean;
  created_at: string;
  updated_at: string;
  display_name: string;
  /** `users.first_name` / `last_name` (2026-12-07); last is null for a one-word name. */
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  graduation_year: number | null;
  major: string | null;
  /** `users.pronouns` (#6780): free text the member set, or null. */
  pronouns: string | null;
  current_city: string | null;
  current_company: string | null;
  /** The preferred contact address (`preferredEmail`, #8944). */
  email: string;
  /** The other emails they share (`otherEmails`). */
  other_emails: string[];
  /**
   * `users.phone` (#3711): the member's own number, stored E.164 when it is a valid number (#5798), or null.
   * Only they set it (`PATCH /v1/users/me`).
   */
  phone: string | null;
  /**
   * `users.birthday_month` and `birthday_day` (#4959), only when the member
   * shares their birthday with their chapter; null otherwise. Never the year.
   */
  birthday_month: number | null;
  birthday_day: number | null;
  /** `members.pledge_class_id` (#3939): one of the chapter's classes, or null. */
  pledge_class_id: string | null;
  /** `members.order_number` (#3939): set by officers, or null. */
  order_number: number | null;
  /** `members.fraternal_position` (#6529): the place inside the class, or null. */
  fraternal_position?: number | null;
  /**
   * Whether the member holds the chapter's Alumni system role. Resolved through
   * `RbacService.getAlumniRoleId`, the lookup {@link MemberService.findAlumniByChapter}
   * and the alumni restrictions also use, so a client splitting a list into
   * actives and alumni can never count one member in both halves, nor disagree
   * with `GET /alumni` or with who is actually restricted (#2484). `false`
   * everywhere for a legacy chapter whose Alumni role has no key, matching that
   * endpoint's empty list.
   */
  is_alumni: boolean;
  /**
   * The member's nickname in this chapter (#8231), shown as their name on
   * the member card with the real name under it. Only on single-member
   * reads, and null while the chapter has nicknames off; list reads (the
   * Directory) carry null, since they show the real name.
   */
  nickname: string | null;
  /**
   * Custom-field values, present only on single-member reads
   * (`findProfileById`) and already filtered to the fields the requesting
   * viewer may see. Omitted from list responses.
   */
  custom_fields?: MemberCustomFieldValue[];
  /**
   * Whether the requesting viewer may remove this member from the chapter
   * (`DELETE /v1/members/{id}`): they hold `members:remove`, it is not their
   * own profile, and the member ranks below them ({@link MemberService.remove}).
   * Present only on single-member reads, so a client offers Remove from
   * chapter only where the API would allow it.
   */
  viewer_can_remove?: boolean;
  /**
   * Whether the requesting viewer may fix this member's name and graduation
   * year (`PATCH /v1/members/{id}/profile`, #4367): see
   * {@link MemberService.profileEditRefusal}. Present only on single-member
   * reads, so a client offers the editor only where the API would allow it.
   */
  viewer_can_edit_profile?: boolean;
  /**
   * Whether the requesting viewer may time this member out of chat or lift
   * their timeout (#6006): `members:timeout` (or `*`), not their own
   * profile, not the President, and ranked below them
   * (`chatTimeoutBlock`). Present only on single-member reads.
   */
  viewer_can_timeout?: boolean;
  /**
   * The member's running chat timeout (#6006), on a single-member read for
   * the member themselves and for a viewer who can time out; null for
   * anyone else, and when there is none.
   */
  chat_timeout_until?: string | null;
  /** Always null since #8299; phone builds in stores still read it. */
  chat_timeout_reason?: null;
  /**
   * Whether the requesting viewer may mute or unmute this member in a
   * channel (#6334): `members:mute` (or `*`) and the timeout's rank rule.
   * Present only on single-member reads.
   */
  viewer_can_mute?: boolean;
  /**
   * The member's mutes (#6334), each on a channel or (`channel_id` null) on
   * every channel, for the member themselves and a viewer who can mute;
   * empty for anyone else.
   */
  chat_mutes?: { channel_id: string | null; reason: null }[];
}

/**
 * The fields an officer may fix on another member's profile (#4367): the two
 * a chapter keeps its records by, and the two a member most often gets wrong
 * or never fills in. Everything else on the profile (photo, phone, bio, major,
 * city, company) is the member's own. `spec/behavior/members.md` § Profiles
 * (Officer corrections).
 */
export type MemberProfileCorrection = UserProfileCorrection;

export type MemberSummary = MemberProfile;

/**
 * Why an officer can't fix the name or year of someone in two chapters: both
 * live on the one `users` row every chapter shows (#4367).
 */
const IN_ANOTHER_CHAPTER_REFUSAL =
  'This member is also in another chapter, so only they can change their name and graduation year.';

/** Why an officer can't change what follows a member outside this chapter. */
export type ProfileEditRefusal =
  NonNullable<ReturnType<typeof rankBlock>> | 'in-another-chapter';

const CORRECTION_REFUSALS: Readonly<Record<ProfileEditRefusal, string>> = {
  self: 'Change your own name and graduation year from your profile.',
  'out-of-reach':
    'You can only edit the profiles of members ranked below you or at your own rank.',
  'in-another-chapter': IN_ANOTHER_CHAPTER_REFUSAL,
};

/**
 * One roster row: enough to render a name, its title and an avatar, and
 * nothing else.
 * Keyed by `user_id` rather than the membership `id` because every consumer
 * looks up by the id chat carries — `chat_messages.sender_id` and a DM
 * channel's `member_ids` are both `users.id`.
 */
export interface MemberRosterEntry {
  user_id: string;
  /** The real name, `users.display_name`: what minutes, tasks and records show. */
  display_name: string;
  /**
   * The member's nickname in this chapter (#8231), or null; null too while
   * the chapter has nicknames off. Chat and mentions show it in place of
   * `display_name` (`shownName`); everything else keeps the real name.
   */
  nickname: string | null;
  avatar_url: string | null;
  /**
   * The paintable color of the member's highest-ranked colored role, or `null`
   * (#3485). Chat paints the author's name in it. Computed here so a chat
   * surface needs no second roles read and never sees `role_ids`.
   */
  role_color: string | null;
  /**
   * The member's title: their highest-ranked office's name, or `null` when
   * they hold no office (`officeTitle`, #7635), the same rule as a channel's
   * member list (`ChannelAccessService.listChannelMembers`). New message
   * draws it under each person (#6449).
   */
  title: string | null;
}

/**
 * What giving a role did for one member (`MemberService.giveRole`): `given`,
 * `already_held` (nothing written), `refused` (a single save would have been
 * refused the same way), or `failed` (the save broke; it is safe to ask
 * again).
 */
export type GiveRoleOutcome = 'given' | 'already_held' | 'refused' | 'failed';

/** What a member's row reads when their save broke, not when it was refused. */
export const GIVE_ROLE_FAILED_MESSAGE =
  "Couldn't save this member. Nothing changed for them; try again.";

export interface GiveRoleResult {
  member_id: string;
  outcome: GiveRoleOutcome;
  /** The refusal's stable code, when it has one; null otherwise. */
  code: string | null;
  /** Why it was refused or failed, in words; null otherwise. */
  message: string | null;
}

function giveRoleResult(
  memberId: string,
  outcome: GiveRoleOutcome,
  refusal?: Refusal,
): GiveRoleResult {
  if (!refusal) {
    return { member_id: memberId, outcome, code: null, message: null };
  }
  const response = refusal.getResponse();
  return {
    member_id: memberId,
    outcome,
    // The single save's own code and words, read by the rules the exception
    // filter reads them by.
    code: errorCodeOf(response) ?? null,
    message: errorMessageOf(response, refusal.message),
  };
}

@Injectable()
export class MemberService {
  private readonly logger = new Logger(MemberService.name);

  constructor(
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(ROLE_TIER_REPOSITORY)
    private readonly tierRepo: IRoleTierRepository,
    private readonly customFieldService: CustomFieldService,
    private readonly rbacService: RbacService,
    private readonly auditLogService: ChapterAuditLogService,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    private readonly channelCache: ChannelCacheService,
    private readonly photoUrls: ProfilePhotoUrlService,
    @Inject(CHAT_MUTE_REPOSITORY)
    private readonly muteRepo: IChatMuteRepository,
    private readonly channelAccess: ChannelAccessService,
    // Removal cascades to the member's scheduled messages, whose uploads it
    // discards (#5017).
    private readonly chatAttachments: ChatAttachmentService,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    private readonly roleEmails: RoleEmailService,
  ) {}

  /**
   * Whether the chapter shows nicknames (#8231; on unless its officers
   * turned them off). A failed read shows real names, which is never wrong,
   * rather than failing the read that asked.
   */
  async nicknamesOn(chapterId: string): Promise<boolean> {
    try {
      return await this.readNicknamesOn(chapterId);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Could not read whether chapter ${chapterId} shows nicknames; showing real names`,
        error,
      );
      return false;
    }
  }

  /**
   * {@link nicknamesOn} for the member's own nickname. A failed read fails the
   * request here: read as "off", it would tell them their officers turned
   * nicknames off (#8968).
   */
  private async readNicknamesOn(chapterId: string): Promise<boolean> {
    const chapter = await this.chapterRepo.findById(chapterId);
    return chapter?.nicknames_enabled !== false;
  }

  /**
   * The nicknames to show from membership rows already read (`select('*')`
   * carries `nickname`), none while the chapter has them off. The chapter
   * row is the request's shared read, so a bootstrap pays no extra trip
   * (#5755).
   */
  private shownNicknamesOf(
    rows: readonly { user_id: string; nickname?: string | null }[],
    on: boolean,
  ): Map<string, string> {
    return on ? nicknamesOf(rows) : new Map();
  }

  /**
   * The caller's own nickname in their current chapter (#8231,
   * `PATCH /v1/members/me/nickname`): set, or cleared with an empty one.
   * Refused while the chapter has nicknames off. Not audited: the member
   * card always shows the real name under it, and officers can turn
   * nicknames off.
   */
  async ownNickname(chapterId: string, memberId: string): Promise<OwnNickname> {
    // Read fresh: the guard's membership may come from the request-context
    // read, which is held for a moment and doesn't carry the nickname.
    const [row, enabled] = await Promise.all([
      this.memberRepo.findById(memberId),
      this.readNicknamesOn(chapterId),
    ]);
    return { nickname: row?.nickname ?? null, enabled };
  }

  async setOwnNickname(
    chapterId: string,
    memberId: string,
    nickname: string | null,
  ): Promise<OwnNickname> {
    if (nicknameProblem(nickname) !== null) {
      throw new InvalidInputError(NICKNAME_COPY.refusal);
    }
    if (!(await this.readNicknamesOn(chapterId))) {
      throw new NotAllowedError(NICKNAME_COPY.off);
    }
    const tidy = tidyNickname(nickname) || null;
    if (tidy && (await this.isAnotherMembersName(chapterId, memberId, tidy))) {
      throw new InvalidInputError(NICKNAME_COPY.taken);
    }
    await this.memberRepo.update(memberId, { nickname: tidy });
    return { nickname: tidy, enabled: true };
  }

  /**
   * Whether a nickname is another member's real name in the chapter (#8231):
   * chat shows a nickname with no real name under it, so "Chris Lee" from
   * Sam would read as Chris, the impersonation #8209 closed for real names.
   */
  private async isAnotherMembersName(
    chapterId: string,
    memberId: string,
    nickname: string,
  ): Promise<boolean> {
    const members = await this.memberRepo.findByChapter(chapterId);
    const others = members
      .filter((row) => row.id !== memberId)
      .map((row) => row.user_id);
    if (others.length === 0) return false;
    const identities = await this.userRepo.findDisplayIdentitiesByIds([
      ...new Set(others),
    ]);
    return identities.some((user) => sameName(user.display_name, nickname));
  }

  async findByChapter(chapterId: string): Promise<MemberSummary[]> {
    const members = await this.memberRepo.findByChapter(chapterId);
    if (!members.length) return [];

    const userIds = [...new Set(members.map((member) => member.user_id))];
    const [users, alumniRoleId] = await Promise.all([
      this.userRepo.findByIds(userIds),
      this.rbacService.getAlumniRoleId(chapterId),
    ]);
    const userMap = new Map(users.map((user) => [user.id, user]));

    const profiles = members.map((member) => {
      const user = userMap.get(member.user_id);
      if (!user) {
        throw new NotFoundError(
          `User not found for member ${member.id} in chapter ${chapterId}`,
        );
      }
      return this.mergeMemberWithUser(member, user, alumniRoleId);
    });
    return this.photoUrls.signRows(profiles, (profile) => profile.user_id);
  }

  async findProfilesByChapter(chapterId: string): Promise<MemberProfile[]> {
    return this.findByChapter(chapterId);
  }

  /**
   * The chapter roster projected to display fields only.
   *
   * Exists so a display surface can resolve a `users.id` to something human
   * without pulling {@link MemberProfile}, which carries `email`, `bio`,
   * `graduation_year`, `current_city` and `current_company`. Chat resolves
   * author names and DM titles on the client, so the fat profile would put the
   * whole chapter's contact details on every member's device to render a name
   * (#1000, and the over-fetch #986 objects to).
   *
   * Costs the membership read plus one chunked user read per `ID_CHUNK_SIZE`
   * ids — two round trips for a chapter up to 100 members, three up to 200 —
   * and the chunks go out concurrently, so latency stays near one. The roles
   * read that colors and titles each entry runs beside the user read, adding
   * no trip. Note the
   * membership read is still `select('*')` and only `user_id` is used from it;
   * narrowing that is separate work.
   *
   * Unlike {@link findByChapter} a member whose user row is missing is skipped
   * rather than thrown on: one orphaned membership row must not 500 the entire
   * chat surface.
   */
  async findRosterByChapter(chapterId: string): Promise<MemberRosterEntry[]> {
    const members = await this.memberRepo.findByChapter(chapterId);
    if (!members.length) return [];

    const userIds = [...new Set(members.map((member) => member.user_id))];
    const [identities, roles, tiers, nicknamesOn] = await Promise.all([
      this.userRepo.findDisplayIdentitiesByIds(userIds),
      // Role colors and titles only decorate names, so a failed roles read
      // paints every name plain and untitled rather than taking the whole
      // roster (and with it every chat author and DM title) down.
      this.roleRepo.findByChapter(chapterId).catch((error: unknown) => {
        logThrowable(
          this.logger,
          'warn',
          `Roster role colors and titles unavailable for chapter ${chapterId}`,
          error,
        );
        return [];
      }),
      // The tiers rank the roles (a role's tier before its own order) and say
      // which are offices (`officeTitle`, #7635); without them the color falls
      // back to `display_order` and only the President's role is a title,
      // rather than failing the roster.
      this.tierRepo.findByChapter(chapterId).catch((error: unknown) => {
        logThrowable(
          this.logger,
          'warn',
          `Roster role tiers unavailable for chapter ${chapterId}; colors rank by display_order and only the President's role is a title`,
          error,
        );
        return [];
      }),
      this.nicknamesOn(chapterId),
    ]);
    const positions = tierPositionsOf(tiers);
    const byId = new Map(identities.map((user) => [user.id, user]));
    // A user holds one membership per chapter, but the read is not keyed that
    // way, so a duplicate row unions its roles rather than replacing them.
    const roleIdsByUser = new Map<string, string[]>();
    for (const member of members) {
      const held = roleIdsByUser.get(member.user_id) ?? [];
      held.push(...(member.role_ids ?? []));
      roleIdsByUser.set(member.user_id, held);
    }

    const nicknames = this.shownNicknamesOf(members, nicknamesOn);
    const roster: MemberRosterEntry[] = [];
    for (const userId of userIds) {
      const user = byId.get(userId);
      if (!user) continue;
      roster.push({
        user_id: user.id,
        display_name: user.display_name,
        nickname: nicknames.get(userId) ?? null,
        avatar_url: user.avatar_url,
        role_color: topRoleColor(
          roles,
          roleIdsByUser.get(userId) ?? [],
          positions,
        ),
        title: officeTitle(roles, roleIdsByUser.get(userId) ?? [], positions),
      });
    }
    return this.photoUrls.signRows(roster, (entry) => entry.user_id);
  }

  /**
   * The birthdays this chapter's members share with it (#4959), for the
   * calendar: who, and the month and day, each photo signed. Members who keep
   * theirs to themselves, or set none, are left out.
   */
  async findBirthdaysByChapter(
    chapterId: string,
  ): Promise<UserSharedBirthday[]> {
    const members = await this.memberRepo.findByChapter(chapterId);
    if (!members.length) return [];
    const userIds = [...new Set(members.map((member) => member.user_id))];
    const birthdays = await this.userRepo.findSharedBirthdaysByIds(userIds);
    birthdays.sort(
      (a, b) =>
        a.birthday_month - b.birthday_month ||
        a.birthday_day - b.birthday_day ||
        a.display_name.localeCompare(b.display_name),
    );
    return this.photoUrls.signRows(birthdays, (entry) => entry.id);
  }

  async findByUserAndChapter(
    userId: string,
    chapterId: string,
  ): Promise<Member> {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) throw new NotFoundError('Member not found');
    return member;
  }

  /** {@link findProfileById} for the member a `users.id` names in this chapter. */
  async findProfileByUserId(
    userId: string,
    chapterId: string,
    viewerUserId: string,
  ): Promise<MemberProfile> {
    // `findByUserAndChapter` already scopes to the chapter, so the profile is
    // built from that row rather than re-read by id.
    const member = await this.findByUserAndChapter(userId, chapterId);
    return this.buildProfile(member, chapterId, viewerUserId);
  }

  /**
   * Set a member's roles, behind the rank rules (#4071) for `actorUserId`
   * unless they hold `*`:
   *
   * - every role added or taken away must rank below the caller's own
   *   (`canAssignRoleOnMemberAt`), whoever the member is: one below the
   *   caller, a peer at their own rank (#5843), or one ranked above them,
   *   the President included (#5903), so a cabinet officer can put the
   *   President on a committee but a chair cannot strip an officer's
   *   officer role;
   * - a caller holding `roles:assign_own_level` also reaches their own rank
   *   for the roles (`assignsAtRank`, #5725) on a member at or below that
   *   rank, so a cabinet officer can make another cabinet officer
   *   Stewardship Chair, but never on a member ranked above them;
   * - on their own row, the caller may not end up holding a permission they
   *   did not already hold, so nobody hands themselves a lower role that
   *   carries more than they have.
   *
   * So a chair holding `roles:manage` can give members the roles below the
   * chairs' tier, and cannot give anyone, least of all themselves, a chair's
   * or officer's role.
   *
   * Nobody ticks the Everyone role: `rolesAfterSave` keeps it on every member,
   * and gives at most one base role (New Member, Actives, Alumni), the one
   * the save adds winning, before any check below sees the list. A save that
   * still names two base roles is refused (`400`, `role.base_conflict`).
   */
  async updateRoles(
    memberId: string,
    requestedRoleIds: string[],
    chapterId: string,
    actorUserId: string,
  ): Promise<Member> {
    const member = await this.memberRepo.findById(memberId);
    if (!member) throw new NotFoundError('Member not found');
    if (member.chapter_id !== chapterId) {
      throw new NotAllowedError('Member not in current chapter');
    }
    return this.saveRoles(member, requestedRoleIds, actorUserId);
  }

  /**
   * {@link updateRoles} over a member already read: every check, and the
   * write, which goes through only if the row still holds what `member`
   * held. So a caller that built `requestedRoleIds` from `member` has its
   * save refused, not applied over the top, when the roles moved since that
   * read. `known` spares a caller saving many members the reads that are
   * the same for each: the chapter's roles and the actor's rank.
   */
  private async saveRoles(
    member: Member,
    requestedRoleIds: string[],
    actorUserId: string,
    known: { roles?: Role[]; rank?: RankContext } = {},
  ): Promise<Member> {
    const chapterId = member.chapter_id;
    const memberId = member.id;
    const roles = known.roles ?? (await this.roleRepo.findByChapter(chapterId));
    const roleIds = rolesAfterSave(requestedRoleIds, member.role_ids, roles);
    if (baseRoleIds(roleIds, roles).length > 1) {
      throw new InvalidInputError({
        code: 'role.base_conflict',
        message:
          'A member holds one of New Member, Actives and Alumni at a time.',
      });
    }

    // Ids the member ALREADY holds are exempt from validation: a row may
    // still carry an id that resolves to no role (fail-safe: it grants
    // nothing), and a client echoing it back must not have its whole save
    // rejected. A role delete strips its id from holders (`delete_role`,
    // #4547), so a client still sending a deleted id is reading stale data.
    const validRoleIds = new Set(roles.map((r) => r.id));
    const heldRoleIds = new Set(member.role_ids);
    const unknownRoleIds = roleIds.filter(
      (id) => !validRoleIds.has(id) && !heldRoleIds.has(id),
    );
    if (unknownRoleIds.length > 0) {
      throw new InvalidInputError(
        `Role IDs do not belong to this chapter: ${unknownRoleIds.join(', ')}`,
      );
    }

    // Wildcard-carrying roles move only through the presidency-transfer flow
    // (RbacService.transferPresidency), which reassigns them atomically and
    // only at the current President's initiative. Keying on the permission
    // rather than the seeded President row also blocks smuggling via any
    // legacy non-system role that carries `*`. Compared as SETS: neither the
    // member row nor the payload is guaranteed duplicate-free, and a
    // length-based comparison would both reject no-op saves and let a
    // duplicated held id mask an addition.
    const wildcardRoleIds = new Set(
      roles
        .filter((r) => r.permissions.includes(SystemPermissions.WILDCARD))
        .map((r) => r.id),
    );
    if (wildcardRoleIds.size > 0) {
      const currentlyHeld = new Set(
        member.role_ids.filter((id) => wildcardRoleIds.has(id)),
      );
      const willHold = new Set(roleIds.filter((id) => wildcardRoleIds.has(id)));
      const changed =
        currentlyHeld.size !== willHold.size ||
        [...currentlyHeld].some((id) => !willHold.has(id));
      if (changed) {
        throw new NotAllowedError(
          'Wildcard-carrying roles cannot be assigned or removed here: move the President role with the presidency-transfer flow, or strip the wildcard from a legacy role via role update first',
        );
      }
    }

    await this.assertRolesWithinReach(
      member,
      roleIds,
      roles,
      actorUserId,
      known.rank,
    );

    // Written only if the row still holds what was read and every newly
    // given role still exists, under the locks `delete_role` takes (#4830).
    // A role delete committing between the reads above and this write would
    // otherwise put its id back and drop the Everyone it gave. The member is
    // read before the roles, so a delete that lands between the two reads
    // still moves the row this write compares against.
    const written = await this.memberRepo.setRoleIds(
      chapterId,
      memberId,
      member.role_ids,
      roleIds,
    );
    if (!written) {
      // The RPC writes nothing for a row that is gone as well as one that
      // moved; a member removed mid-save is a 404, not a reload.
      if (!(await this.memberRepo.findById(memberId))) {
        throw new NotFoundError('Member not found');
      }
      throw new ConflictError(
        "This member's roles changed while you were saving. Reload and try again.",
      );
    }
    await this.roleEmails.tellNewHolder(
      chapterId,
      member.user_id,
      member.role_ids,
      roleIds,
    );
    return withoutChatTimeout(written);
  }

  /**
   * Gives one role to several members (#6449, Directory's "give a role to
   * several members"). Each member is saved on its own through the single
   * save ({@link saveRoles}), with the role added to what they hold, so
   * every rule of a single save applies to each: rank and permissions within
   * the caller's reach, one base role at a time (giving Actives takes New
   * Member), no wildcard role, and the write refused if their roles moved
   * since they were read. One member's refusal doesn't stop the rest: the
   * answer says what happened to each, in the order asked.
   *
   * The chapter's roles and the caller's rank are read once for the request,
   * as a single save reads them once.
   */
  async giveRole(
    roleId: string,
    memberIds: readonly string[],
    chapterId: string,
    actorUserId: string,
  ): Promise<GiveRoleResult[]> {
    const roles = await this.roleRepo.findByChapter(chapterId);
    if (!roles.some((role) => role.id === roleId)) {
      throw new InvalidInputError('That role is not in this chapter');
    }
    const rank = await this.rbacService.getRankContext(chapterId, actorUserId);
    const results: GiveRoleResult[] = [];
    for (const memberId of [...new Set(memberIds)]) {
      try {
        const member = await this.memberRepo.findById(memberId);
        if (!member || member.chapter_id !== chapterId) {
          throw new NotFoundError('Member not found');
        }
        if (member.role_ids.includes(roleId)) {
          results.push(giveRoleResult(memberId, 'already_held'));
          continue;
        }
        // The list is built from this read and the write is compared against
        // it, so roles that moved meanwhile refuse the save, never undo it.
        await this.saveRoles(
          member,
          [...member.role_ids, roleId],
          actorUserId,
          { roles, rank },
        );
        results.push(giveRoleResult(memberId, 'given'));
      } catch (error) {
        if (isRefusal(error)) {
          results.push(giveRoleResult(memberId, 'refused', error));
          continue;
        }
        // Earlier members are already saved, so a failure here must not cost
        // the caller their answers: it is this member's answer, and reported.
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'member-give-role',
          message: `Giving a role failed for member ${memberId} in chapter ${chapterId}`,
          error,
        });
        results.push({
          member_id: memberId,
          outcome: 'failed',
          code: null,
          message: GIVE_ROLE_FAILED_MESSAGE,
        });
      }
    }
    return results;
  }

  /** The rank rules of {@link updateRoles}; see there. */
  private async assertRolesWithinReach(
    member: Member,
    roleIds: readonly string[],
    roles: readonly Role[],
    actorUserId: string,
    rank?: RankContext,
  ): Promise<void> {
    const context =
      rank ??
      (await this.rbacService.getRankContext(member.chapter_id, actorUserId));
    const { reach, positions } = context;
    if (reach.wildcard) return;

    const byId = new Map(roles.map((role) => [role.id.toLowerCase(), role]));
    const resolve = (ids: readonly string[]) =>
      [...new Set(ids.map((id) => id.toLowerCase()))]
        .map((id) => byId.get(id))
        .filter((role): role is Role => role !== undefined);
    const before = resolve(member.role_ids);
    const after = resolve(roleIds);
    const beforeIds = new Set(before.map((role) => role.id));
    const afterIds = new Set(after.map((role) => role.id));
    // The Everyone role moves only as `rolesAfterSave` settles it, never at
    // the caller's request, so it is not one the caller gives or takes.
    const changed = [
      ...after.filter((role) => !beforeIds.has(role.id)),
      ...before.filter((role) => !afterIds.has(role.id)),
    ].filter((role) => role.system_key !== SystemRoleKeys.EVERYONE);
    if (changed.length === 0) return;

    // A base-role swap `rolesAfterSave` made is in `changed` too, so giving
    // the President a lower base role can't take away one at or above the
    // caller. The caller's own row ranks at their own rank, so it takes the
    // same rule as a peer's.
    const memberRank = holderRank(before, positions);
    if (
      changed.some(
        (role) =>
          !canAssignRoleOnMemberAt(
            reach,
            roleRank(role, positions),
            memberRank,
          ),
      )
    ) {
      throw new NotAllowedError({
        code: ROLE_ASSIGN_OUT_OF_REACH_CODE,
        message:
          'That role, or this member, ranks too high for your role to change.',
      });
    }
    // Nobody hands out a permission they don't hold, to anyone: a lower role
    // can still carry one (a role outside the tiers, an override), and a
    // second account would otherwise collect it. What the Everyone role
    // carries is exempt, since every member gets it (`permissionsNotGivable`,
    // shared with the clients' "+ Add" list).
    const missing = permissionsNotGivable(
      { wildcard: reach.wildcard, held: reach.permissions },
      flattenPermissionSets(
        after
          .filter((role) => !beforeIds.has(role.id))
          .map((role) => role.permissions),
      ),
      roles,
    );
    if (missing.length > 0) {
      throw new NotAllowedError({
        code: ROLE_ASSIGN_PERMISSION_NOT_HELD_CODE,
        message: `You can only give roles whose permissions you hold: ${missing.join(', ')}.`,
      });
    }
  }

  /**
   * `firstFinish` is true for the one request that turned the flag on (#5627),
   * which is when the chapter is told who joined (`InviteService.announceJoin`).
   *
   * Finishing is one-way since #5627. `false` used to restart the first-run
   * tour (web's Replay tour, its only caller, went with the tours); now it
   * changes nothing, because a reset would let the next `true` announce the
   * join again to the inviter and every officer.
   */
  async updateOnboarding(
    memberId: string,
    completed: boolean,
  ): Promise<{ member: Member; firstFinish: boolean }> {
    if (completed) {
      const { member, changed } =
        await this.memberRepo.completeOnboarding(memberId);
      return { member, firstFinish: changed };
    }
    const member = await this.memberRepo.findById(memberId);
    if (!member) throw new NotFoundError('Member not found');
    return { member, firstFinish: false };
  }

  /**
   * The caller's first walk through the front door (#6560), on their account
   * so it holds across devices and chapters: set once, and every later call
   * answers the same time. 404 for an account that is gone.
   */
  async markFrontDoorSeen(userId: string): Promise<string> {
    const seenAt = await this.userRepo.markFrontDoorSeen(userId);
    if (!seenAt) throw new NotFoundError('User not found');
    return seenAt;
  }

  /**
   * Record that this member has dismissed `moduleKey`'s ops-setup nudge in this
   * chapter (#492). Idempotent: re-dismissing an already-dismissed nudge is a
   * no-op write rather than a duplicate array entry, so a double-click or a
   * retried request cannot grow the column without bound.
   *
   * Read-then-write rather than a Postgres `array_append`, because the repository
   * boundary takes whole column values and the array is at most five entries —
   * the width of `MEMBER_DISMISSAL_KEYS` (the four nudges and the setup
   * checklist).
   *
   * That does open a lost-update window, and it is **reachable**, not theoretical:
   * dismissing one nudge falls the next one through immediately, putting a fresh
   * dismiss control under the cursor, so two writes can overlap and the later one
   * erases the earlier key. The client closes that path by serializing the
   * writes: `useDismissOpsNudge` carries `scope: { id: 'ops-nudge-dismiss' }`,
   * so TanStack will not start a second dismissal while one with that scope is
   * pending, and the second read therefore sees the first write. Pinned by
   * `packages/hooks/src/use-ops-nudges.spec.tsx`. (An earlier revision disabled
   * the dismiss control instead; that greys out the successor card for the whole
   * retry window and indefinitely offline, which is a dead-end control.)
   * A cross-tab or cross-device race can still lose one, and that is accepted
   * rather than fixed with an RPC: the entire cost is that one already-dismissed
   * card reappears on the next load and is dismissed again. If this column ever
   * carries something a member cannot trivially redo, this needs to become an
   * atomic `array_append` first.
   */
  async dismissOpsNudge(
    memberId: string,
    moduleKey: string,
    dismiss = true,
  ): Promise<Member> {
    const member = await this.memberRepo.findById(memberId);
    if (!member) throw new NotFoundError('Member not found');

    const dismissed = member.dismissed_ops_nudges ?? [];
    if (dismissed.includes(moduleKey) === dismiss) return member;

    return this.memberRepo.update(memberId, {
      dismissed_ops_nudges: dismiss
        ? [...dismissed, moduleKey]
        : dismissed.filter((key) => key !== moduleKey),
    });
  }

  async remove(
    memberId: string,
    chapterId: string,
    actorUserId: string,
  ): Promise<void> {
    const member = await this.memberRepo.findById(memberId);
    if (!member) throw new NotFoundError('Member not found');
    if (member.chapter_id !== chapterId) {
      throw new NotAllowedError('Member not in current chapter');
    }
    await this.assertRemovable(member, actorUserId);
    // The row delete below cascades to their scheduled messages (#5017):
    // read their uploads now, before anything changes, so a failed read
    // refuses the removal with nothing done; they are discarded once the rows
    // are gone.
    const scheduled = await this.chatAttachments.scheduledUploadsIn({
      chapterId,
      memberId,
    });
    // #711: purge this chapter's profile-photo folder before the row goes.
    // No independent sweep reaps orphaned profile photos (unlike generated
    // report exports, which the 24h retention sweep covers regardless), so a
    // storage failure here throws and blocks the removal — retryable, same
    // as the account-deletion avatar purge — rather than silently orphaning
    // the objects. A missing bucket/prefix is "nothing to purge", not a
    // failure (`IStorageProvider.listFiles`'s own contract).
    //
    // Deliberately ordered before the row delete rather than after, even
    // though the folder prefix itself only needs chapter_id + user_id (both
    // already in hand) and not the row: purging first means the common
    // failure mode — storage errors — never leaves photos behind, at the
    // cost of a narrower one — `memberRepo.delete` failing *after* a
    // successful purge leaves a still-active member with no photo for this
    // chapter until they re-upload. That is judged the better trade: the
    // reverse order (delete row, then purge) would reopen this issue's own
    // bug on every purge failure, permanently, since a member already
    // removed cannot be removed again to retry it.
    const photoFolder = profileFolderPrefix(chapterId, member.user_id);
    const photoPaths = await this.storageProvider.listFiles(
      PROFILES_BUCKET,
      photoFolder,
    );
    if (photoPaths.length > 0) {
      await this.storageProvider.deleteFiles(PROFILES_BUCKET, photoPaths);
    }
    // `avatar_url` is a global column on `users`, not scoped to this
    // chapter — it can point into whatever chapter's folder the photo last
    // uploaded in, including this one, and survives a chapter removal since
    // the user row itself does not. Left alone, a member removed from this
    // chapter but still active in another would render a broken avatar
    // everywhere their profile appears, pointing at an object this purge
    // just deleted. Mirrors `AccountDeletionService.avatarUrlFolder`'s same
    // check, narrowed to "does it point into the folder just purged" since
    // remove() (unlike account deletion) doesn't already know every chapter
    // the user is in.
    const user = await this.userRepo.findById(member.user_id);
    if (user?.avatar_url?.includes(`${photoFolder}/`)) {
      await this.userRepo.update(member.user_id, { avatar_url: null });
    }
    // #1302: off every PRIVATE channel in this chapter before the row goes.
    // A left-behind id admits nobody while they are out of the chapter
    // (`canAccessChannel` requires chapter membership first), but a re-invite
    // creates a new `members` row for the same `users.id`, and that id would
    // let them straight back into every private channel they were added to,
    // full history included. Before the row delete for the photo purge's
    // reason: a failure here blocks the removal, which is retryable, instead
    // of leaving ids behind that no later removal of this member can reach.
    const prunedChannelIds =
      await this.channelRepo.removeUserFromPrivateChannels(
        chapterId,
        member.user_id,
      );
    // `member_ids` and `who_can_see` decide who is pushed a channel's messages,
    // and a re-invite inside the cache's TTL would otherwise be pushed from
    // the stale list (`ChannelCacheService`). Evict after each call so a
    // failure in the second never leaves the first's committed prune cached.
    for (const channelId of prunedChannelIds) {
      this.channelCache.invalidate(channelId);
    }
    const strippedListChannelIds =
      await this.channelRepo.removeUserFromChannelAccessLists(
        chapterId,
        member.user_id,
      );
    for (const channelId of strippedListChannelIds) {
      this.channelCache.invalidate(channelId);
    }
    try {
      await this.memberRepo.delete(memberId);
    } catch (error) {
      // The prune has committed, so a member who is still in the chapter is
      // now off these channels. Say which, so an officer can add them back.
      // caught-failure-exempt: rethrown; AllExceptionsFilter reports the 5xx
      logThrowable(
        this.logger,
        'error',
        `Member row delete failed after their channels were pruned (chapter ${chapterId}, member ${memberId}, user ${member.user_id}, private channels [${prunedChannelIds.join(', ')}], list channels [${strippedListChannelIds.join(', ')}])`,
        error,
      );
      throw error;
    }
    await this.chatAttachments.discardCascadedUploads(
      scheduled,
      'member-removed',
    );
    // Written before the orphan-presidency check below, not after: that check
    // deliberately fails loud (spec/behavior/rbac.md's flag is security-load-
    // bearing, so a failure to set it must not be silently swallowed), and
    // this removal's own audit trail must land regardless of whether that
    // later, unrelated check succeeds — the member is already gone either way.
    await this.auditLogService.record({
      chapterId,
      actorUserId,
      action: 'member_removed',
      targetType: 'member',
      targetId: memberId,
      diff: {
        user_id: member.user_id,
        // Which PRIVATE channels the removal took them off (#1302).
        private_channel_ids: prunedChannelIds,
        // Which channels' who-can-see / who-can-post lists stripped `user:<id>` (#8451).
        channel_list_ids: strippedListChannelIds,
      },
    });
    // Removing the current President is one of the two ways a chapter can be
    // orphaned (spec/behavior/rbac.md § Presidency Transfer "Edge case") — the
    // other is account deletion, flagged from AccountDeletionService. No-ops
    // when this member did not hold the President role.
    await this.rbacService.flagIfPresidentRemoved(
      chapterId,
      member.role_ids,
      actorUserId,
    );
  }

  /**
   * Why `actorUserId` may not remove `member`, or `null` when they may. The
   * rank rules (#4071, `spec/behavior/rbac.md` § Rank) applied to removal:
   *
   * - nobody removes themselves. There is no leave-chapter flow, and a
   *   President who removed their own membership would orphan the chapter;
   * - a caller without `*` removes only members ranked below them, so a chair
   *   with `members:remove` cannot remove an officer or another chair.
   *
   * `members:remove` itself is the route's guard; this only narrows it.
   */
  private async removalRefusal(
    member: Member,
    actorUserId: string,
    rankContext: () => Promise<RankContext> = this.rankContextFor(
      member,
      actorUserId,
    ),
  ): Promise<string | null> {
    switch (
      rankBlock(
        member,
        actorUserId,
        await rankContextOrSkip(member, actorUserId, rankContext),
        'below',
      )
    ) {
      case 'self':
        return "You can't remove yourself from the chapter.";
      case 'out-of-reach':
        return 'You can only remove members ranked below you.';
      default:
        return null;
    }
  }

  /**
   * One read of `actorUserId`'s rank context in `member`'s chapter, shared by
   * every check that asks for it. A profile read checks both removal and
   * correction for the same viewer, so it reads the context once.
   */
  private rankContextFor(
    member: Member,
    actorUserId: string,
  ): () => Promise<RankContext> {
    let pending: Promise<RankContext> | undefined;
    return () =>
      (pending ??= this.rbacService.getRankContext(
        member.chapter_id,
        actorUserId,
      ));
  }

  private async assertRemovable(
    member: Member,
    actorUserId: string,
  ): Promise<void> {
    const refusal = await this.removalRefusal(member, actorUserId);
    if (refusal) throw new NotAllowedError(refusal);
  }

  /**
   * Why `actorUserId` may not fix `member`'s name or graduation year
   * (`PATCH /v1/members/{id}/profile`, #4367), or `null` when they may. The
   * route's guard is `roles:manage`, the officers who already set a member's
   * roles and pledge class; this narrows it the way removal is narrowed:
   *
   * - not your own profile: you change yours from your profile, where the
   *   rest of it lives;
   * - only members ranked below you or at your own rank (#4071,
   *   `spec/behavior/rbac.md` § Rank; a peer since #5900), so a chair can't
   *   rename the President but a cabinet officer can fix a fellow cabinet
   *   officer's year;
   * - only a member of this chapter alone. The name and year live on `users`,
   *   shared by every chapter a person is in, and one chapter's officers must
   *   not change what another chapter shows. A member in two chapters keeps
   *   both fields to themselves.
   */
  private async profileEditRefusal(
    member: Member,
    actorUserId: string,
    rankContext: () => Promise<RankContext> = this.rankContextFor(
      member,
      actorUserId,
    ),
  ): Promise<ProfileEditRefusal | null> {
    const [context, inAnotherChapter] = await Promise.all([
      rankContextOrSkip(member, actorUserId, rankContext),
      this.isInAnotherChapter(member),
    ]);
    const block = rankBlock(member, actorUserId, context, 'peer');
    return block ?? (inAnotherChapter ? 'in-another-chapter' : null);
  }

  /**
   * The member, when the actor may change what follows them outside this
   * chapter: their name and year, or their release ring (#7336). 403 with
   * the caller's words for each refusal.
   */
  async memberInProfileReach(
    memberId: string,
    chapterId: string,
    actorUserId: string,
    refusals: Readonly<Record<ProfileEditRefusal, string>>,
  ): Promise<Member> {
    const member = await this.memberRepo.findById(memberId);
    if (!member) throw new NotFoundError('Member not found');
    if (member.chapter_id !== chapterId) {
      throw new NotAllowedError('Member not in current chapter');
    }
    const refusal = await this.profileEditRefusal(member, actorUserId);
    if (refusal) throw new NotAllowedError(refusals[refusal]);
    return member;
  }

  /** Whether `member`'s person also belongs to a chapter other than this one. */
  private async isInAnotherChapter(member: Member): Promise<boolean> {
    const memberships = await this.memberRepo.findByUser(member.user_id);
    return memberships.some((other) => other.chapter_id !== member.chapter_id);
  }

  /**
   * `viewer_can_edit_profile` for a profile read: {@link profileEditRefusal}'s
   * answer, skipped where the permissions already settle it. A failed read
   * answers `false` rather than failing the profile: the write re-checks.
   */
  private async viewerCanEditProfile(
    member: Member,
    viewerUserId: string,
    permissions: readonly string[],
    rankContext: () => Promise<RankContext>,
  ): Promise<boolean> {
    if (member.user_id === viewerUserId) return false;
    const wildcard = permissions.includes(SystemPermissions.WILDCARD);
    if (!wildcard && !permissions.includes(SystemPermissions.ROLES_MANAGE)) {
      return false;
    }
    try {
      // A `*` holder outranks everyone but themselves, so only the
      // other-chapter rule is left to read.
      if (wildcard) return !(await this.isInAnotherChapter(member));
      return (
        (await this.profileEditRefusal(member, viewerUserId, rankContext)) ===
        null
      );
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Read for viewer_can_edit_profile failed (chapter ${member.chapter_id}, member ${member.id})`,
        error,
      );
      return false;
    }
  }

  /**
   * An officer fixes another member's name or graduation year (#4367): a
   * typo'd name, or the class year a new member never filled in. Writes the
   * member's `users` row, which is why {@link profileEditRefusal} limits it to
   * members of this chapter alone (re-checked at the write, under the row's
   * lock, #4484), and records the old and new values in the
   * chapter audit log. A field left out is unchanged; an unchanged value
   * writes nothing.
   */
  async correctProfile(
    memberId: string,
    chapterId: string,
    actorUserId: string,
    changes: MemberProfileCorrection,
  ): Promise<MemberProfile> {
    const member = await this.memberInProfileReach(
      memberId,
      chapterId,
      actorUserId,
      CORRECTION_REFUSALS,
    );

    const user = await this.userRepo.findById(member.user_id);
    if (!user || user.deleted_at) {
      throw new NotFoundError('User not found');
    }

    // One `{ from, to }` pair per changed field, the audit line's convention
    // (`SystemAuditPayload.diff`), so `#chapter-audit` reads "Paul edited a
    // member's profile · Ethan Smith to Paul" (a name diff reads as the
    // names, `auditLineText`, #5801).
    const patch: MemberProfileCorrection = {};
    const diff: Record<string, { from: unknown; to: unknown }> = {};
    if (
      changes.display_name !== undefined &&
      changes.display_name !== user.display_name
    ) {
      patch.display_name = changes.display_name;
      diff.display_name = { from: user.display_name, to: changes.display_name };
    }
    if (
      changes.graduation_year !== undefined &&
      changes.graduation_year !== user.graduation_year
    ) {
      patch.graduation_year = changes.graduation_year;
      diff.graduation_year = {
        from: user.graduation_year,
        to: changes.graduation_year,
      };
    }

    if (Object.keys(patch).length > 0) {
      // The refusal above read memberships before this write; an invite to
      // another chapter redeemed in between would let this chapter rename
      // someone that chapter now shows. The RPC re-checks under the row's
      // lock and writes in the same transaction (#4484).
      const outcome = await this.userRepo.correctSingleChapterProfile(
        user.id,
        chapterId,
        patch,
      );
      if (outcome === 'other_chapter') {
        throw new NotAllowedError(IN_ANOTHER_CHAPTER_REFUSAL);
      }
      if (outcome === 'not_member') {
        throw new NotFoundError('Member not found');
      }
      if (outcome === 'missing') {
        throw new NotFoundError('User not found');
      }
      // An officer's name settles it as the confirmed real name (#8209):
      // the member isn't sent to the name step to type over it, and from
      // here only an officer changes it.
      if (patch.display_name !== undefined && !user.name_confirmed_at) {
        await this.userRepo.update(user.id, {
          name_confirmed_at: new Date().toISOString(),
        });
      }
      await this.auditLogService.record({
        chapterId,
        actorUserId,
        action: 'member_profile_corrected',
        targetType: 'member',
        targetId: member.id,
        // Whose profile, as `member_removed` records it, so Logs can name
        // them (#5817).
        diff: { ...diff, user_id: member.user_id },
      });
    }
    return this.buildProfile(member, chapterId, actorUserId);
  }

  async findProfileById(
    memberId: string,
    chapterId: string,
    viewerUserId: string,
  ): Promise<MemberProfile> {
    const member = await this.memberRepo.findById(memberId);
    if (!member) throw new NotFoundError('Member not found');
    if (member.chapter_id !== chapterId) {
      throw new NotAllowedError('Member not in current chapter');
    }
    return this.buildProfile(member, chapterId, viewerUserId);
  }

  /**
   * `viewer_can_remove` for a profile read: {@link removalRefusal}'s answer,
   * without its reads where the permissions already settle it. A viewer
   * without `members:remove` or `*` gets `false` with no rank read, a `*`
   * holder reaches everyone but themselves, and only an officer holding
   * `members:remove` alone pays for the rank context. A failed rank read
   * answers `false` rather than failing the whole profile: the removal
   * re-checks it anyway.
   */
  private async viewerCanRemove(
    member: Member,
    viewerUserId: string,
    permissions: readonly string[],
    rankContext: () => Promise<RankContext>,
  ): Promise<boolean> {
    if (member.user_id === viewerUserId) return false;
    if (permissions.includes(SystemPermissions.WILDCARD)) return true;
    if (!permissions.includes(SystemPermissions.MEMBERS_REMOVE)) return false;
    try {
      return (
        (await this.removalRefusal(member, viewerUserId, rankContext)) === null
      );
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Rank read for viewer_can_remove failed (chapter ${member.chapter_id}, member ${member.id})`,
        error,
      );
      return false;
    }
  }

  /**
   * `viewer_can_timeout` and `viewer_can_mute` for a profile read (#6006,
   * #6334): each needs its permission (or `*`), and both then need
   * `chatTimeoutBlock`'s rank rule, which is answered once for the two. The
   * member's own permissions are read only for a viewer who holds either. A
   * failed read answers `false`: the write re-checks.
   */
  private async viewerCanModerate(
    member: Member,
    viewerUserId: string,
    permissions: readonly string[],
    rankContext: () => Promise<RankContext>,
  ): Promise<{ timeout: boolean; mute: boolean }> {
    const none = { timeout: false, mute: false };
    if (member.user_id === viewerUserId) return none;
    const wildcard = permissions.includes(SystemPermissions.WILDCARD);
    const holds = {
      timeout:
        wildcard || permissions.includes(SystemPermissions.MEMBERS_TIMEOUT),
      mute: wildcard || permissions.includes(SystemPermissions.MEMBERS_MUTE),
    };
    if (!holds.timeout && !holds.mute) return none;
    try {
      const reachable = await this.rankAllowsModeration(
        member,
        viewerUserId,
        wildcard,
        rankContext,
      );
      return reachable ? holds : none;
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Read for viewer_can_timeout/viewer_can_mute failed (chapter ${member.chapter_id}, member ${member.id})`,
        error,
      );
      return none;
    }
  }

  /** Whether the rank rule lets the viewer moderate `member` (#6006). */
  private async rankAllowsModeration(
    member: Member,
    viewerUserId: string,
    wildcard: boolean,
    rankContext: () => Promise<RankContext>,
  ): Promise<boolean> {
    // A `*` viewer reads no rank context (it outranks everyone), so one
    // permissions read says whether the member is the President. Anyone else
    // reads the context, which holds every role and answers that too.
    if (wildcard) {
      const memberPermissions = await this.rbacService.getEffectivePermissions(
        member.chapter_id,
        member.user_id,
      );
      return !memberPermissions.includes(SystemPermissions.WILDCARD);
    }
    const context = await rankContextOrSkip(member, viewerUserId, rankContext);
    return (
      chatTimeoutBlock(
        member,
        viewerUserId,
        context ? memberHoldsWildcard(context, member) : false,
        context,
      ) === null
    );
  }

  /**
   * The mutes in channels `viewerUserId` reads (#6334), so a profile never
   * names a channel, or carries a reason about one, the viewer can't see. A
   * member usually has none or one, so this is a read or two at most.
   */
  private async mutesVisibleTo(
    mutes: readonly ChatMute[],
    chapterId: string,
    viewerUserId: string,
  ): Promise<ChatMute[]> {
    if (mutes.length === 0) return [];
    // A mute on every channel names none, so anyone it is served to sees it.
    const readable = await Promise.all(
      mutes.map((mute) =>
        mute.channel_id === null
          ? Promise.resolve(true)
          : this.channelAccess.canRead(
              mute.channel_id,
              chapterId,
              viewerUserId,
            ),
      ),
    );
    return mutes.filter((_, index) => readable[index]);
  }

  /** The profile of a membership row already known to be in `chapterId`. */
  private async buildProfile(
    member: Member,
    chapterId: string,
    viewerUserId: string,
  ): Promise<MemberProfile> {
    // The user fetch and the viewer's permission resolution are independent
    // (the latter keys off the viewer, not the target member), so run them
    // together rather than serially.
    const [user, permissions, alumniRoleId] = await Promise.all([
      this.userRepo.findById(member.user_id),
      this.rbacService.getEffectivePermissions(chapterId, viewerUserId),
      this.rbacService.getAlumniRoleId(chapterId),
    ]);
    if (!user) throw new NotFoundError('User not found');

    // Custom-field visibility is enforced server-side: resolve the viewer's
    // allowed visibility tiers from their effective permissions + whether they
    // are this member, then only those fields' values are fetched.
    const allowed = allowedVisibilities(
      permissions,
      member.user_id === viewerUserId,
    );
    const rankContext = this.rankContextFor(member, viewerUserId);
    // Mutes are the member's and their moderators' business (#6334): read
    // only for the member or a `members:mute` holder, and kept below only for
    // the member or a viewer the rank rule lets mute them.
    const isSelf = member.user_id === viewerUserId;
    const mayReadMutes =
      isSelf ||
      permissions.includes(SystemPermissions.WILDCARD) ||
      permissions.includes(SystemPermissions.MEMBERS_MUTE);
    const [
      customFields,
      viewerCanRemove,
      viewerCanEditProfile,
      viewerCanModerate,
      mutes,
    ] = await Promise.all([
      this.customFieldService.findVisibleValuesForMember(
        chapterId,
        member.id,
        allowed,
      ),
      this.viewerCanRemove(member, viewerUserId, permissions, rankContext),
      this.viewerCanEditProfile(member, viewerUserId, permissions, rankContext),
      this.viewerCanModerate(member, viewerUserId, permissions, rankContext),
      mayReadMutes
        ? this.muteRepo.listForMember(chapterId, member.id).catch((error) => {
            // Fails soft like the viewer flags beside it: a profile with no
            // mute lines beats no profile.
            logThrowable(
              this.logger,
              'warn',
              `Read for chat_mutes failed (chapter ${chapterId}, member ${member.id})`,
              error,
            );
            return [];
          })
        : Promise.resolve([]),
    ]);
    const visibleMutes = await this.mutesVisibleTo(
      isSelf || viewerCanModerate.mute ? mutes : [],
      chapterId,
      viewerUserId,
    );
    // The timeout is the member's and the moderators' business (#6006).
    const seesTimeout =
      member.user_id === viewerUserId ||
      permissions.includes(SystemPermissions.WILDCARD) ||
      permissions.includes(SystemPermissions.MEMBERS_TIMEOUT);
    const timeout = seesTimeout ? chatTimeoutStateOf(member) : null;

    const nickname =
      this.shownNicknamesOf([member], await this.nicknamesOn(chapterId)).get(
        member.user_id,
      ) ?? null;

    return this.photoUrls.signRow(
      {
        ...this.mergeMemberWithUser(member, user, alumniRoleId),
        nickname,
        custom_fields: customFields,
        viewer_can_remove: viewerCanRemove,
        viewer_can_edit_profile: viewerCanEditProfile,
        viewer_can_timeout: viewerCanModerate.timeout,
        chat_timeout_until: timeout?.until ?? null,
        // Always null since #8299; phone builds in stores still read it.
        chat_timeout_reason: null,
        viewer_can_mute: viewerCanModerate.mute,
        // Ids only, of channels the viewer reads: the client names them from
        // its own channel list.
        chat_mutes: visibleMutes.map((mute) => ({
          channel_id: mute.channel_id,
          reason: null,
        })),
      },
      member.user_id,
    );
  }

  /**
   * Directory search (#579/#588): name, email, and visibility-scoped
   * custom-field values, per spec/behavior/members.md → Directory. Field
   * values are matched separately from the name/email pass because they need
   * the viewer's resolved visibility tiers rather than a plain substring
   * check on an already-fetched column.
   */
  async searchByChapterAndName(
    chapterId: string,
    query: string,
    viewerUserId: string,
  ): Promise<MemberProfile[]> {
    const members = await this.memberRepo.findByChapter(chapterId);
    if (!members.length) return [];

    const userIds = [...new Set(members.map((m) => m.user_id))];
    const [users, alumniRoleId] = await Promise.all([
      this.userRepo.findByIds(userIds),
      this.rbacService.getAlumniRoleId(chapterId),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u]));

    const q = query.trim().toLowerCase();
    const nameOrEmailMatchedUserIds = new Set(
      users
        .filter(
          (u) =>
            u.display_name.toLowerCase().includes(q) ||
            // Every email their card shows, not only the preferred one.
            [preferredEmail(u), ...otherEmails(u)].some((address) =>
              address.toLowerCase().includes(q),
            ),
        )
        .map((u) => u.id),
    );

    const matchedMemberIds = await this.searchCustomFieldMatches(
      chapterId,
      members,
      viewerUserId,
      q,
    );

    // Match before merging: only matching members are built into profiles,
    // which keeps a large-chapter search from mapping the whole roster.
    const results: MemberProfile[] = [];
    for (const member of members) {
      const user = userMap.get(member.user_id);
      if (!user) continue;
      if (
        nameOrEmailMatchedUserIds.has(user.id) ||
        matchedMemberIds.has(member.id)
      ) {
        results.push(this.mergeMemberWithUser(member, user, alumniRoleId));
      }
    }
    return this.photoUrls.signRows(results, (profile) => profile.user_id);
  }

  /**
   * Member ids in `members` whose visible custom-field values match `q`,
   * scoped to what `viewerUserId` may see (spec/behavior/members.md →
   * Directory: "a viewer can only match on field values they are permitted
   * to see"). `self`-tier fields only ever match the viewer's own row — a
   * value the viewer cannot read on `GET /members/:id` must never surface
   * another member in search either.
   */
  private async searchCustomFieldMatches(
    chapterId: string,
    members: Member[],
    viewerUserId: string,
    q: string,
  ): Promise<Set<string>> {
    const permissions = await this.rbacService.getEffectivePermissions(
      chapterId,
      viewerUserId,
    );
    // isSelf=true so the caller's own `self`-tier fields are candidates; the
    // per-row self scoping below still restricts a match to their own member id.
    const allowed = allowedVisibilities(permissions, true);
    const fields = await this.customFieldService.findFieldIdsByVisibility(
      chapterId,
      allowed,
    );
    if (!fields.length) return new Set();

    const selfFieldIds = new Set(
      fields.filter((f) => f.visibility === 'self').map((f) => f.id),
    );
    const values = await this.customFieldService.findValuesMatching(
      fields.map((f) => f.id),
      q,
    );

    const viewerMemberId = members.find((m) => m.user_id === viewerUserId)?.id;

    const matched = new Set<string>();
    for (const row of values) {
      if (!row.value?.toLowerCase().includes(q)) continue;
      if (selfFieldIds.has(row.field_id)) {
        if (row.member_id === viewerMemberId) matched.add(row.member_id);
      } else {
        matched.add(row.member_id);
      }
    }
    return matched;
  }

  async findAlumniByChapter(
    chapterId: string,
    filter?: AlumniFilter,
  ): Promise<MemberProfile[]> {
    const alumniRoleId = await this.rbacService.getAlumniRoleId(chapterId);
    if (!alumniRoleId) return [];

    const members = await this.memberRepo.findByChapter(chapterId);

    const alumniMembers: Member[] = [];
    const userIdsSet = new Set<string>();
    for (const m of members) {
      if (m.role_ids.includes(alumniRoleId)) {
        alumniMembers.push(m);
        userIdsSet.add(m.user_id);
      }
    }
    if (!alumniMembers.length) return [];

    const userIds = Array.from(userIdsSet);
    const users = await this.userRepo.findByIds(userIds);

    // Filter the users before building profiles, so a large chapter merges only
    // the matches. Measured 2026-03-20 (#147) at 10,000 members over 50
    // iterations: ~363ms mapping first, ~175ms filtering first.
    const filteredUsers = users.filter((u) =>
      this.matchesUserFilter(u, filter),
    );
    if (!filteredUsers.length) return [];

    const userMap = new Map(filteredUsers.map((u) => [u.id, u]));

    const results: MemberProfile[] = [];
    for (const member of alumniMembers) {
      const user = userMap.get(member.user_id);
      if (user) {
        results.push(this.mergeMemberWithUser(member, user, alumniRoleId));
      }
    }
    return this.photoUrls.signRows(results, (profile) => profile.user_id);
  }

  private matchesUserFilter(user: User, filter?: AlumniFilter): boolean {
    if (!filter) return true;
    if (
      filter.graduation_year !== undefined &&
      user.graduation_year !== filter.graduation_year
    ) {
      return false;
    }
    if (filter.city !== undefined) {
      const cityMatch = user.current_city
        ?.toLowerCase()
        .includes(filter.city.toLowerCase());
      if (!cityMatch) return false;
    }
    if (filter.company !== undefined) {
      const companyMatch = user.current_company
        ?.toLowerCase()
        .includes(filter.company.toLowerCase());
      if (!companyMatch) return false;
    }
    return true;
  }

  /**
   * Carries the stored `avatar_url` through unsigned. Every public read above
   * passes its result through `photoUrls` before returning it, because the
   * `profiles` bucket is private and a bare path renders nothing.
   */
  private mergeMemberWithUser(
    member: Member,
    user: User,
    alumniRoleId: string | null,
  ): MemberProfile {
    const isAlumni =
      alumniRoleId !== null && member.role_ids.includes(alumniRoleId);
    return {
      ...withoutChatTimeout(member),
      // Set by the single-member read alone, where the chapter's switch is
      // checked (`buildProfile`).
      nickname: null,
      is_alumni: isAlumni,
      display_name: user.display_name,
      first_name: user.first_name ?? null,
      last_name: user.last_name ?? null,
      avatar_url: user.avatar_url,
      bio: user.bio,
      graduation_year: user.graduation_year,
      major: user.major,
      pronouns: user.pronouns ?? null,
      current_city: user.current_city,
      current_company: user.current_company,
      email: preferredEmail(user),
      other_emails: otherEmails(user),
      phone: user.phone ?? null,
      ...sharedBirthday(user),
    };
  }
}

/** The month and day a member shares with their chapter, or nulls (#4959). */
function sharedBirthday(
  user: User,
): Pick<MemberProfile, 'birthday_month' | 'birthday_day'> {
  const shared =
    user.birthday_visibility === 'chapter' &&
    user.birthday_month != null &&
    user.birthday_day != null;
  return {
    birthday_month: shared ? (user.birthday_month ?? null) : null,
    birthday_day: shared ? (user.birthday_day ?? null) : null,
  };
}
