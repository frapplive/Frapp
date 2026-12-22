import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { SCHOOL_REPOSITORY } from '#domain/repositories/school.repository.interface';
import type { ISchoolRepository } from '#domain/repositories/school.repository.interface';
import { RUSH_BID_REPOSITORY } from '#domain/repositories/rush-bid.repository.interface';
import type { IRushBidRepository } from '#domain/repositories/rush-bid.repository.interface';
import { PLEDGE_CLASS_REPOSITORY } from '#domain/repositories/pledge-class.repository.interface';
import type { IPledgeClassRepository } from '#domain/repositories/pledge-class.repository.interface';
import { Invite, type InviteShare } from '#domain/entities/invite.entity';
import { resolveInviteToken, type ResolvedInviteToken } from './invite-token';
import type { Role } from '#domain/entities/role.entity';
import {
  SystemPermissions,
  SystemRoleKeys,
  WILDCARD,
} from '#domain/constants/permissions';
import { isSubscriptionHardLocked } from '#domain/constants/subscription-grace';
import { isUniqueViolation } from '#domain/constants/postgres-error-codes';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';
import { displayNamesById } from './display-names';
import {
  buildInvitedList,
  invitedListUserIds,
  nameInvitedList,
  type InvitedList,
  type ListedInvite,
} from './invited-list';
import type { RankContext } from '#domain/utils/rank-context';
import {
  extraRoleRefusal,
  inviteRefusal,
  everyoneRoleOf,
  MAX_INVITE_EXTRA_ROLES,
} from '#domain/utils/invite-reach';
import {
  DAILY_LIMIT_WINDOW_MS,
  INVITE_EMAILS_PER_CHAPTER_PER_DAY,
  INVITE_EMAILS_PER_INVITER_PER_DAY,
} from '#domain/constants/daily-send-limits';
import {
  rollingWindowRoom,
  waitPhrase,
  type RollingWindowRoom,
} from '#domain/utils/rolling-window';
import { ActivationService } from './activation.service';
import { LegalAcceptanceService } from './legal-acceptance.service';
import { EMAIL_PROVIDER } from '#domain/adapters/email.interface';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import { EMAIL_SEND_CONCURRENCY, mapWithConcurrency } from './email-send-pool';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  resolveAppOrigin,
  buildJoinUrl,
} from '../../infrastructure/email/invite-link.util';
import {
  assertHttpsJoinOrigin,
  dedupeEmails,
  EVERYONE_ROLE_NAME,
  MEMBER_JOINED_AUDIENCE,
  needsBaseRole,
  POSSIBLE_EXISTING_MEMBER_CODE,
} from '@repo/validation';
import { chapterCardMarkText } from '#domain/utils/chapter-card-mark';
import {
  findPossibleExistingMember,
  possibleExistingMemberMessage,
} from '#domain/utils/possible-existing-member';

/**
 * What an invite is for, read without using it up (#3352). Only what the
 * person holding the token is about to see anyway once they join.
 */
export interface InvitePreview {
  chapter_name: string;
  university: string;
  /**
   * The chapter's text mark, resolved by `chapterCardMarkText`, which
   * applies the org override first. The rule clients read is the `mark_text`
   * description on `InvitePreviewResponseDto` (invite.dto.ts).
   */
  mark_text: string | null;
  accent_color: string | null;
  /** The inviter's display name, or null when their profile is gone. */
  invited_by: string | null;
  /**
   * The invite's own role, which the redeem grants (`resolveRedeemRole`);
   * the redeem may add Everyone beside it (`resolveRedeemRoles`). Null when
   * it would grant none (the invite's role is gone and the chapter has no
   * Everyone role to fall back to), or only Everyone, which no card names.
   * An invite the redeem would refuse (#1830) gets no preview: `preview`
   * answers 403 and `/mine` leaves it out.
   */
  role: string | null;
  /**
   * The other roles joining grants beside `role` (#8315), by their current
   * names: those the redeem would still grant ({@link grantedExtraRoles}).
   * Empty when it grants none, and on a link that doesn't work.
   */
  extra_roles: string[];
  expires_at: string;
}

/**
 * One invite waiting for the caller's verified address
 * (`GET /v1/invites/mine`, #3776): the preview card's facts plus the token the
 * join screen redeems.
 */
export interface PendingInvite extends InvitePreview {
  /** The invite's chapter (#6561). */
  chapter_id: string;
  token: string;
}

/**
 * The address Supabase Auth has verified for this account, or null.
 * `email_confirmed_at` is set by a confirmed sign-up or a sign-in code, or by an
 * OAuth provider that reports the address verified. Hosted projects require
 * confirmation (docs/ops/deployment/supabase.md#auth-settings-hosted-dashboard-or-management-api),
 * and `auth-email-confirm` in scripts/ci/staging-conformance.mjs asserts it
 * daily on both, because with autoconfirm on anyone could claim an invitee's
 * address. A pending
 * email change sits in `new_email`, not `email`, until it is confirmed too.
 */
export function verifiedEmailOf(
  user:
    | { email?: string | null; email_confirmed_at?: string | null }
    | null
    | undefined,
): string | null {
  if (!user?.email || !user.email_confirmed_at) return null;
  return user.email;
}

/**
 * Where an invite stands, for the inviter's list (`GET /v1/invites`).
 * `revoked` before `joined` because a revoke also sets `used_at`; `expired`
 * only for one nobody used.
 */
export type InviteStatus = 'pending' | 'joined' | 'expired' | 'revoked';

export function inviteStatus(invite: Invite, now = new Date()): InviteStatus {
  if (invite.revoked_at) return 'revoked';
  if (invite.used_at) return 'joined';
  if (new Date(invite.expires_at) <= now) return 'expired';
  return 'pending';
}

/**
 * The officers' join notice body for a member who holds no base role (#5802):
 * the state, not a direction, as the profile's dashed chip says it.
 */
export const NO_BASE_ROLE_JOIN_BODY = 'No base role yet';

/**
 * What the invite's sender is told when someone joins with it (#5625): their
 * own invite, so it says so, rather than the officers' "<name> joined".
 */
function inviterNoticeTitle(
  name: string | undefined,
  chapterLink: boolean,
): string {
  const who = name || 'Someone';
  return chapterLink
    ? `${who} joined with your chapter link`
    : `${who} accepted your invite`;
}

/**
 * An invite's state as its link tells it (#5625). A chapter link is never
 * `used`: any number of people join with it until it expires or is turned off.
 * A link that would otherwise work, into a chapter whose subscription locks it
 * (`isSubscriptionHardLocked`, the redeem's own 403), reads `locked`: nothing
 * is wrong with the link, and it works again once the chapter is restored.
 */
function linkState(
  invite: Invite,
  described: { refused: boolean; locked: boolean },
  now: Date,
): InviteLinkState {
  if (invite.revoked_at || described.refused) return 'off';
  if (invite.used_at && !invite.reusable) return 'used';
  if (new Date(invite.expires_at) <= now) return 'expired';
  if (described.locked) return 'locked';
  return 'live';
}

/**
 * How long after it was made a dead link still names its chapter and sender
 * (#5625). Long enough to find a link in last month's texts and ask for a new
 * one; past it, an old token tells its holder nothing, as one that never
 * existed doesn't.
 */
export const DEAD_INVITE_DETAILS_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** One row of `GET /v1/invites`: the stored invite plus its status. */
function toListItem(invite: ListedInvite, now: Date): InviteListItem {
  return {
    id: invite.id,
    token: invite.token,
    role: invite.role,
    extra_roles: invite.extra_roles,
    email: invite.email ?? null,
    status: inviteStatus(invite, now),
    expires_at: invite.expires_at,
    used_at: invite.used_at,
    revoked_at: invite.revoked_at ?? null,
    created_at: invite.created_at,
    reusable: invite.reusable === true,
  };
}

export interface InviteListItem {
  id: string;
  token: string;
  role: string;
  /**
   * The other roles it grants beside `role` (#8315), by their current names;
   * a role deleted since is left out.
   */
  extra_roles: string[];
  email: string | null;
  status: InviteStatus;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
  /** The chapter link (#3353), which many people join with. */
  reusable: boolean;
}

/**
 * How long a chapter link works (#3353, Paul 2026-11-19: "One chapter link,
 * 7 days"): long enough for a Discord post to reach everyone, short enough
 * that a link someone forwards doesn't work forever.
 */
export const CHAPTER_LINK_DAYS = 7;

/**
 * How long a personal invite works (Paul 2026-11-19, #5625: "7 days", up from
 * 24 hours). A link texted on a Friday night was dead by Sunday; a week
 * matches the chapter link and Discord's default, and an officer can still
 * revoke one sooner.
 */
export const INVITE_DAYS = 7;

/**
 * Whether an invite link can still be used, as the invite screen tells it
 * before anyone signs in (`POST /v1/invites/details`, #5625). `off` covers a
 * revoked invite and one its sender can no longer grant: neither can be
 * joined, and both are answered the same way, by asking the sender for a new
 * link. `locked` is a working link into a chapter whose subscription is
 * inactive ({@link linkState}).
 */
export type InviteLinkState = 'live' | 'expired' | 'used' | 'off' | 'locked';

/** What the invite screen shows for a link, dead or alive (#5625). */
export interface InviteDetails extends InvitePreview {
  state: InviteLinkState;
  /** The chapter, so a signed-in visitor already in it is told so before Join. */
  chapter_id: string;
  /** How many members the chapter has: "41 members" on the card. 0 on a link that doesn't work. */
  member_count: number;
  /** When the invite was made: "sent it on Friday, November 14" on a dead card. */
  sent_at: string;
}

export interface BulkEmailInviteResult {
  /** The new invites, as `GET /v1/invites` lists them. */
  invites: InviteListItem[];
  /** Addresses whose invite token was created but the email failed to send. */
  failed: string[];
}

/** The emailed-invite ceiling's refusal (429), on top of its sentence. */
export const INVITE_EMAIL_LIMIT_CODE = 'invite.email_daily_limit';

/**
 * What the sender reads at the emailed-invite ceiling: which ceiling, how many
 * are left, when this batch would fit, and that a share link works now. The
 * clients show it as written (`SERVER_MESSAGE_PATTERNS` in
 * `@repo/validation`), so it is in the sender's words.
 */
export function emailInviteLimitMessage(
  ceiling: RollingWindowRoom & {
    who: 'chapter' | 'inviter';
    limit: number;
    roomAt: Date;
  },
  needed: number,
  now: Date,
): string {
  const left = ceiling.remaining === 0 ? 'none' : String(ceiling.remaining);
  const first =
    ceiling.who === 'chapter'
      ? `Your chapter can email up to ${ceiling.limit} invites in 24 hours and has ${left} left.`
      : `You can email up to ${ceiling.limit} invites in 24 hours and have ${left} left.`;
  const these = needed === 1 ? 'this one' : `these ${needed}`;
  return `${first} You can send ${these} in ${waitPhrase(ceiling.roomAt, now)}, or share an invite link now.`;
}

/** The seeded Everyone role's name before #4191, which older builds send. */
const LEGACY_MEMBER_ROLE_NAME = 'Member';

@Injectable()
export class InviteService {
  private readonly logger = new Logger(InviteService.name);

  constructor(
    @Inject(INVITE_REPOSITORY) private readonly inviteRepo: IInviteRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly notificationService: NotificationService,
    private readonly activation: ActivationService,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: IEmailProvider,
    private readonly config: ConfigService,
    private readonly legalAcceptance: LegalAcceptanceService,
    private readonly rbac: RbacService,
    @Inject(SCHOOL_REPOSITORY) private readonly schoolRepo: ISchoolRepository,
    @Inject(RUSH_BID_REPOSITORY) private readonly bidRepo: IRushBidRepository,
    @Inject(PLEDGE_CLASS_REPOSITORY)
    private readonly pledgeClassRepo: IPledgeClassRepository,
  ) {}

  private prepareInviteData(
    chapterId: string,
    createdBy: string,
    role: Role,
    email: string | null = null,
    reusable = false,
    extraRoles: readonly Role[] = [],
  ): Partial<Invite> {
    const expiresAt = new Date();
    expiresAt.setHours(
      expiresAt.getHours() + (reusable ? CHAPTER_LINK_DAYS : INVITE_DAYS) * 24,
    );

    return {
      token: randomUUID(),
      chapter_id: chapterId,
      // Both (#7613): the redeem goes by the id, so a rename can't lose it,
      // and installed phone builds read the name.
      role: role.name,
      role_id: role.id,
      extra_role_ids: extraRoles.map((extra) => extra.id),
      expires_at: expiresAt.toISOString(),
      created_by: createdBy,
      email,
      reusable,
    };
  }

  /**
   * #422: resolve the role an invite is issued with.
   *
   * Order: the caller's explicit role → the chapter's configured
   * `default_invite_role_id` → the seeded Member system role. Naming a role
   * always wins, so this changes nothing for callers that already pass one.
   *
   * Blank and whitespace-only are treated as "not named" rather than passed
   * through. `@IsString()` accepts `""`, and an empty role name matches no
   * row at redeem time, so letting it through would silently demote the
   * invite to the Member fallback — the exact failure this default exists to
   * remove, arrived at by a different route.
   *
   * The invite stores the role's id and its name (#7613): the redeem goes
   * by the id ({@link inviteRoleIn}), so renaming the role later doesn't
   * change what the invite grants; the name is what installed phone builds
   * read.
   *
   * A chapter default the sender couldn't invite into themselves gives way to
   * the Everyone role (#4546), as web's picker falls back to it: a chair on
   * the phone, which names no role, still sends a working invite rather than
   * a 403. A role the sender names is never swapped.
   */
  private async resolveInviteRole(
    chapterId: string,
    requested: string | undefined,
    inviterUserId: string,
    requestedExtras?: readonly string[],
  ): Promise<{ role: Role; extras: Role[]; context: RankContext }> {
    const [resolved, context] = await Promise.all([
      this.resolveInviteRoleName(chapterId, requested),
      this.rbac.getRankContext(chapterId, inviterUserId),
    ]);
    let role = resolved;
    const member = everyoneRoleOf(context);
    if (
      !requested?.trim() &&
      member &&
      inviteRefusal(context, namedRole(context, role)) !== null &&
      inviteRefusal(context, member) === null
    ) {
      role = member.name;
    }
    const picked = existingInviteRole(context, role);
    assertInviteRoleWithinReach(context, picked);
    const extras = resolveExtraRoles(context, picked, requestedExtras);
    return { role: picked, extras, context };
  }

  /**
   * Which of the chapter's invites `userId` may see, copy and revoke (#4546):
   * those granting a role they could invite someone into now
   * (`assertInviteRoleWithinReach`), judged by what the redeem grants
   * ({@link redeemedRole}). The rest still work, and whoever ranks high
   * enough still sees them, but a lower officer neither gets their link nor
   * stops them. Paul, 2026-11-13: officers cannot hand out an invite ranked
   * above their own, minted or reused. A `*` holder sees every invite.
   */
  private async inviteVisibility(
    chapterId: string,
    userId: string,
  ): Promise<{
    visible: (invite: Invite) => boolean;
    /**
     * The invite with `role` reading its role's current name (#7613), and
     * its other roles' current names (#8315).
     */
    current: (invite: Invite) => ListedInvite;
  }> {
    const context = await this.rbac.getRankContext(chapterId, userId);
    return {
      visible: visibilityIn(context),
      current: (invite) => listedIn(context, invite),
    };
  }

  /**
   * The ids of the roles `userId` may invite someone into
   * (`GET /v1/invites/roles`), so the invite dialog offers only those. The
   * Everyone role is among them whenever the caller may invite at all.
   */
  async findInvitableRoleIds(
    chapterId: string,
    userId: string,
  ): Promise<string[]> {
    const context = await this.rbac.getRankContext(chapterId, userId);
    return context.roles
      .filter((role) => inviteRefusal(context, role) === null)
      .map((role) => role.id);
  }

  private async resolveInviteRoleName(
    chapterId: string,
    requested?: string,
  ): Promise<string> {
    const explicit = requested?.trim();
    if (
      explicit === LEGACY_MEMBER_ROLE_NAME ||
      explicit === EVERYONE_ROLE_NAME
    ) {
      // Mobile builds already in the stores send "Member", the seeded role's
      // name before it became Everyone (#4191), and the founding wizard sends
      // "Everyone" by name; both mean the chapter's Everyone role, whatever
      // it is called, so neither meets the unknown-role 400 (#1830). Stored as sent, a role
      // created later under that freed name would capture the invite at
      // redeem, unchecked against the inviter's rank, so it names the
      // Everyone role instead, unless a role still carries that name.
      const roles = await this.roleRepo.findByChapter(chapterId);
      if (roles.some((r) => r.name === explicit)) return explicit;
      const everyone = roles.find(
        (r) => r.system_key === SystemRoleKeys.EVERYONE,
      );
      return everyone?.name ?? explicit;
    }
    if (explicit) return explicit;

    // Independent reads, so they overlap rather than stack: this path only
    // runs when the caller named no role, and it would otherwise add two
    // serial round-trips to an invite that previously issued none.
    const [roles, chapter] = await Promise.all([
      this.roleRepo.findByChapter(chapterId),
      this.chapterRepo.findById(chapterId),
    ]);

    const defaultRoleId = chapter?.default_invite_role_id ?? null;
    if (defaultRoleId) {
      const configured = roles.find((r) => r.id === defaultRoleId);
      // A configured id that no longer resolves should not be possible —
      // `on delete set null` clears it — but a stale read races a concurrent
      // role delete, and falling through to Everyone beats issuing an invite
      // whose role name is `undefined`.
      if (configured) return configured.name;
      this.logger.warn(
        `Chapter ${chapterId} has default_invite_role_id ${defaultRoleId} that resolves to no role; falling back to the Everyone role.`,
      );
    }

    const everyone = roles.find(
      (r) => r.system_key === SystemRoleKeys.EVERYONE,
    );
    if (everyone) return everyone.name;

    throw new BadRequestException({
      code: 'invite.role_unresolved',
      message:
        'No role was named, this chapter has no default invite role configured, and it has no seeded Everyone role to fall back to.',
    });
  }

  async create(
    chapterId: string,
    createdBy: string,
    requestedRole?: string,
    requestedExtras?: readonly string[],
  ): Promise<InviteListItem> {
    // No billing check here by design — subscription state is enforced at the
    // request boundary by ChapterGuard, not in this service. Do not read that
    // as "invites are ungated": the controller is @FreeTier() (so an
    // `incomplete` chapter may mint, per the Chunk 03 wedge) but this route is
    // also @GraceBlocked(), which blocks minting on `past_due` even inside the
    // 3-day grace window. `canceled` blocks it too.
    const { role, extras } = await this.resolveInviteRole(
      chapterId,
      requestedRole,
      createdBy,
      requestedExtras,
    );
    const data = this.prepareInviteData(
      chapterId,
      createdBy,
      role,
      null,
      false,
      extras,
    );
    const invite = await this.inviteRepo.create(data);
    // Funnel step 2 (#267). Recorded after the write so an invite that failed
    // to persist never counts as one the chapter created.
    await this.activation.record(chapterId, 'activation-first-invite-created', {
      batch_size: 1,
    });
    return toListItem(withExtraNames(invite, extras), new Date());
  }

  /**
   * The chapter links (#3353): links an officer posts where the chapter will
   * see them, such as its Discord. Anyone who opens one joins at the role the
   * officer picked for it (#5633, Paul 2026-11-19: "Officer picks it per
   * link"), until it expires after {@link CHAPTER_LINK_DAYS} days or an
   * officer turns it off; a chapter has at most one live link per role, so a
   * pledge class link and a brothers link can be out at once. Newest first,
   * and only those granting a role the caller could invite someone into
   * ({@link inviteVisibility}): a higher officer's link is not theirs to
   * copy. Expired ones are returned, so the screen can say they expired.
   */
  async findChapterLinks(
    chapterId: string,
    userId: string,
  ): Promise<InviteListItem[]> {
    const [links, { visible, current }] = await Promise.all([
      this.inviteRepo.findChapterLinks(chapterId),
      this.inviteVisibility(chapterId, userId),
    ]);
    const now = new Date();
    return links.filter(visible).map((link) => toListItem(current(link), now));
  }

  /**
   * Every visible chapter link, plus the role a body-less POST makes a link
   * for (`defaultRole`, which the pickers start on) and that role's link
   * (`link`). Phone builds from before #5633 show only `link` and post no
   * body to "Make a new link", so `link` has to be the link that post turns
   * off, never another role's. Both are null when the caller can't invite
   * into the default role.
   */
  async findChapterLinkView(
    chapterId: string,
    userId: string,
  ): Promise<{
    link: InviteListItem | null;
    links: InviteListItem[];
    defaultRole: string | null;
  }> {
    const [links, defaultRole] = await Promise.all([
      this.findChapterLinks(chapterId, userId),
      this.resolveInviteRole(chapterId, undefined, userId).then(
        ({ role }) => role.name,
        () => null,
      ),
    ]);
    const link =
      defaultRole === null
        ? null
        : // The default role's own link: the one with no other roles, which
          // is also the one members pass on (`findMyChapterLinkShare`).
          (links.find(
            (item) =>
              item.role === defaultRole && item.extra_roles.length === 0,
          ) ?? null);
    return { link, links, defaultRole };
  }

  /**
   * A new chapter link for `requestedRole` (the chapter's default invite role
   * when none is named, as before #5633) plus `requestedExtras`, replacing
   * the live link that grants exactly those roles: the old link stops working
   * the moment the new one exists, so an officer who thinks a link spread too
   * far makes a new one. Links for any other set of roles are untouched
   * (#8315): a New Member link and a New Member + Social Chair link live side
   * by side. Each role must be one the caller could invite someone into
   * (`resolveInviteRole`, 403 otherwise), as for a personal invite.
   */
  async createChapterLink(
    chapterId: string,
    createdBy: string,
    requestedRole?: string,
    requestedExtras?: readonly string[],
  ): Promise<InviteListItem> {
    // The link it replaces grants exactly the roles `resolveInviteRole` just
    // let the caller give, so it is always one they may see and stop.
    const [resolved, links] = await Promise.all([
      this.resolveInviteRole(
        chapterId,
        requestedRole,
        createdBy,
        requestedExtras,
      ),
      this.inviteRepo.findChapterLinks(chapterId),
    ]);
    const { role, context } = resolved;
    // Sorted by id, so the same set is always the same stored array and the
    // one-link-per-set indexes see two officers making it as one.
    const extras = [...resolved.extras].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    const extraIds = extras.map((extra) => extra.id);
    // By the role it grants, not the name it was made under (#7613): a link
    // made before the role was renamed is still that role's link.
    const current = links.find(
      (link) =>
        inviteRoleIn(context, link)?.id === role.id &&
        sameIds(link.extra_role_ids, extraIds),
    );
    // The database allows one live link per stored NAME and set too
    // (`invites_one_chapter_link_per_roles`, kept so the #7613 migration only
    // adds). Another role's link made under this name, before that role was
    // renamed, would refuse the insert below; refuse first, before this
    // set's own link is turned off, rather than leave it with none.
    const holder = links.find(
      (link) =>
        link.role === role.name &&
        sameIds(link.extra_role_ids, extraIds) &&
        inviteRoleIn(context, link)?.id !== role.id,
    );
    if (holder) {
      throw new ConflictException({
        code: 'invite.chapter_link_conflict',
        message: `A chapter link made before a role was renamed still uses the name "${role.name}". Turn off the ${withCurrentRoleName(context, holder).role} link first, then make this one.`,
      });
    }
    if (current) await this.inviteRepo.markRevoked(current.id);
    let invite: Invite;
    try {
      invite = await this.inviteRepo.create(
        this.prepareInviteData(chapterId, createdBy, role, null, true, extras),
      );
    } catch (error) {
      // Another officer made one for these roles at the same moment
      // (`invites_one_chapter_link_per_role_ids`, or the name index above).
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          code: 'invite.chapter_link_conflict',
          message:
            'Another officer just made a chapter link for these roles. Reload to see it.',
        });
      }
      throw error;
    }
    await this.activation.record(chapterId, 'activation-first-invite-created', {
      batch_size: 1,
    });
    return toListItem(
      withExtraNames(
        invite,
        extraRolesIn(context, { extra_role_ids: extraIds }),
      ),
      new Date(),
    );
  }

  async createBatch(
    chapterId: string,
    createdBy: string,
    requestedRole: string | undefined,
    count: number,
    requestedExtras?: readonly string[],
  ): Promise<Invite[]> {
    const { role, extras } = await this.resolveInviteRole(
      chapterId,
      requestedRole,
      createdBy,
      requestedExtras,
    );
    const inviteData: Partial<Invite>[] = Array.from({ length: count }, () =>
      this.prepareInviteData(chapterId, createdBy, role, null, false, extras),
    );

    const invites = await this.inviteRepo.createMany(inviteData);
    await this.activation.record(chapterId, 'activation-first-invite-created', {
      batch_size: invites.length,
    });
    return invites;
  }

  /**
   * Create one invite token per email address and send each an emailed join
   * link. Same gating as `create`/`createBatch` — no billing check here; the
   * subscription rules live in the controller's decorators, which are
   * `@FreeTier()` *and* `@GraceBlocked()`. The latter is what blocks minting
   * on a `past_due` chapter, so these decorators gate this route rather than
   * exempting it.
   *
   * Email delivery is best-effort per address: a send failure never rolls
   * back the invite token (the token is still valid and can be shared
   * manually), it is only reported back in `failed` so the caller can retry
   * or fall back to the share link for those addresses. A failed send is
   * marked on its invite, so it doesn't count toward the daily ceilings
   * ({@link insertWithinDailyCeilings}).
   */
  async createWithEmails(
    chapterId: string,
    createdBy: string,
    requestedRole: string | undefined,
    emails: string[],
    requestedExtras?: readonly string[],
  ): Promise<BulkEmailInviteResult> {
    const { role, extras, context } = await this.resolveInviteRole(
      chapterId,
      requestedRole,
      createdBy,
      requestedExtras,
    );
    const uniqueEmails = dedupeEmails(emails);

    // The address rides on the row so the inviter's list can name who each
    // invite went to (`GET /v1/invites`), not show a token.
    const inviteData = uniqueEmails.map((email) =>
      this.prepareInviteData(chapterId, createdBy, role, email, false, extras),
    );
    const origin = resolveAppOrigin(this.config);
    // Refuse a public http: APP_URL before inserting tokens. mintJoinUrl
    // would otherwise throw inside the send loop, after the insert, and
    // bypass the per-address `.catch` on sendInviteEmail.
    assertHttpsJoinOrigin(new URL(origin));
    const [invites, chapter, inviter] = await Promise.all([
      this.insertWithinDailyCeilings(chapterId, createdBy, inviteData),
      // The email names the chapter and who sent it, so the recipient knows
      // what they are joining before they open the link. Read alongside the
      // insert; a missing row, or a failed read, only drops that line from the
      // email, because the tokens are already in by then.
      this.chapterRepo.findById(chapterId).catch(() => null),
      this.userRepo.findById(createdBy).catch(() => null),
    ]);

    // The email names the role as the invite card does (#5628).
    const emailedRole = shownInviteRole(role);

    // Correlate by token rather than by array position: each token was
    // generated here, before the insert, so it is a stable key regardless of
    // what order the repository happens to return rows in — `createEmailed`'s
    // interface makes no ordering guarantee, and a positional zip would
    // silently mis-attribute which address gets which join link if that ever
    // changed.
    const emailByToken = new Map(
      inviteData.map((data, i) => [data.token as string, uniqueEmails[i]]),
    );

    const deliveries = await mapWithConcurrency(
      invites,
      EMAIL_SEND_CONCURRENCY,
      async (invite) => {
        const to = emailByToken.get(invite.token)!;
        // `sendInviteEmail` is documented to never throw, but that guarantee
        // is convention rather than something the type system enforces —
        // the `.catch` keeps one misbehaving provider implementation from
        // rejecting the whole batch and losing every already-created token.
        const sent = await this.emailProvider
          .sendInviteEmail({
            to,
            joinUrl: buildJoinUrl(invite.token, origin),
            role: emailedRole,
            validDays: INVITE_DAYS,
            chapterName: chapter?.name ?? null,
            inviterName: inviter?.display_name ?? null,
          })
          .catch(() => false);
        return { id: invite.id, to, sent };
      },
    );
    const failed = deliveries.filter((d) => !d.sent).map((d) => d.to);
    await this.inviteRepo
      .markEmailFailed(
        chapterId,
        deliveries.filter((d) => !d.sent).map((d) => d.id),
      )
      .catch((error: unknown) =>
        // The invites keep counting toward the daily ceilings, which errs on
        // the side of sending less.
        logThrowable(
          this.logger,
          'warn',
          'Failed to mark invites whose email was not sent',
          error,
        ),
      );
    await this.replaceOlderInvites(
      chapterId,
      visibilityIn(context),
      deliveries.filter((d) => d.sent).map((d) => d.to),
      new Set(invites.map((invite) => invite.id)),
    );

    await this.activation.record(chapterId, 'activation-first-invite-created', {
      batch_size: invites.length,
    });

    const now = new Date();
    return {
      invites: invites.map((invite) =>
        toListItem(withExtraNames(invite, extras), now),
      ),
      failed,
    };
  }

  /**
   * The seat an accepted bid saves (#5973, #6561,
   * `spec/behavior/ifc-recruitment.md` § Bids): one invite bound to the PNM's
   * rush email, carrying the chapter's new-member role, that **emails no
   * one**. The prospect walks in through the bid itself (`BidService.accept`
   * redeems it), and an older build's join screen lists it to their verified
   * address (`findPendingForVerifiedEmail`), so the old path gets in without
   * a second email. Kept apart from the daily email ceilings, since it sends
   * nothing.
   *
   * It is made as from the first of `senders` (whoever confirmed it, then
   * whoever recorded or extended the bid) who may invite someone into the
   * role now: the redeem checks its sender the same way
   * ({@link resolveRedeemRoles}), so a seat from anyone else would be
   * refused when the PNM opens it. With none, or on any failure, the answer
   * is null and the acceptance stands either way.
   *
   * `reuse` is the seat an earlier try made (`rush_candidates.bid_invite_id`):
   * while it is still live it is answered again rather than a second minted,
   * so a retried confirm never leaves two seats. It is read before the role,
   * so a seat already saved survives the role setting being cleared since
   * (`roleId` null), and a failed read throws rather than answer null, which
   * the caller would take for a seat that is gone.
   */
  async createSeatForAcceptedProspect(input: {
    chapterId: string;
    senders: readonly string[];
    roleId: string | null;
    email: string;
    reuse?: string | null;
  }): Promise<Invite | null> {
    if (input.reuse) {
      const existing = await this.inviteRepo.findById(input.reuse);
      // A live seat is answered again; so is one already used, whose
      // redeem then answers "already used" for the caller to read the
      // membership it made. A revoked or expired one gives way to a new one.
      const status = existing ? inviteStatus(existing) : null;
      if (
        existing &&
        existing.chapter_id === input.chapterId &&
        (status === 'pending' || status === 'joined')
      ) {
        return existing;
      }
    }
    if (!input.roleId) return null;
    try {
      const [role] = await this.roleRepo.findByIds(
        [input.roleId],
        input.chapterId,
      );
      if (!role || role.permissions.includes('*')) return null;
      const createdBy = await this.firstSenderFor(
        input.chapterId,
        input.senders,
        role.id,
      );
      if (!createdBy) return null;
      return await this.inviteRepo.create(
        this.prepareInviteData(
          input.chapterId,
          createdBy,
          role,
          input.email.trim().toLowerCase(),
        ),
      );
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Accepted prospect's seat was not saved (chapter ${input.chapterId})`,
        error,
      );
      return null;
    }
  }

  /**
   * Takes back a seat nobody will use (#6561): one a second try at an
   * accepted bid made before learning the first had claimed one. Never
   * throws: a seat left behind is an email-bound invite that expires.
   */
  async discardSeat(inviteId: string): Promise<void> {
    try {
      await this.inviteRepo.revokePending([inviteId]);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `A spare bid seat was not taken back (invite ${inviteId})`,
        error,
      );
    }
  }

  /**
   * The first of `senders` who may invite someone into `roleId` now: holds
   * `members:invite` (or everything) and reaches the role by rank, as the
   * redeem requires of an invite's sender.
   */
  private async firstSenderFor(
    chapterId: string,
    senders: readonly string[],
    roleId: string,
  ): Promise<string | null> {
    for (const sender of [...new Set(senders)]) {
      const context = await this.rbac.getRankContext(chapterId, sender);
      const role = context.roles.find((r) => r.id === roleId);
      const mayInvite =
        context.reach.wildcard ||
        context.reach.permissions.has(SystemPermissions.MEMBERS_INVITE);
      if (role && mayInvite && inviteRefusal(context, role) === null) {
        return sender;
      }
    }
    return null;
  }

  /**
   * Inserts the batch only when it fits under the daily emailed-invite
   * ceilings (`daily-send-limits.ts`): the chapter's, and the sender's across
   * all their chapters, each counting the emailed invites of the last 24
   * hours whose send didn't fail. The repository counts and inserts in one
   * step, one batch per chapter and sender at a time, so batches sent
   * together can't pass a ceiling between them. A batch that doesn't fit is
   * refused (429) whole, before any token is made or email sent, saying how
   * many are left and when this batch would fit; share links send no email
   * and stay open meanwhile.
   */
  private async insertWithinDailyCeilings(
    chapterId: string,
    createdBy: string,
    inviteData: Partial<Invite>[],
  ): Promise<Invite[]> {
    const now = new Date();
    const result = await this.inviteRepo.createEmailed({
      chapterId,
      createdBy,
      invites: inviteData.map((data) => ({
        token: data.token as string,
        role: data.role as string,
        role_id: data.role_id ?? null,
        extra_role_ids: data.extra_role_ids ?? [],
        expires_at: data.expires_at as string,
        email: data.email as string,
      })),
      since: new Date(now.getTime() - DAILY_LIMIT_WINDOW_MS),
      chapterLimit: INVITE_EMAILS_PER_CHAPTER_PER_DAY,
      inviterLimit: INVITE_EMAILS_PER_INVITER_PER_DAY,
    });
    if (result.outcome === 'ok') return result.invites;

    const needed = inviteData.length;
    const room = (times: string[], limit: number) =>
      rollingWindowRoom(times, limit, needed, now, DAILY_LIMIT_WINDOW_MS);
    const ceilings = [
      {
        who: 'chapter' as const,
        limit: INVITE_EMAILS_PER_CHAPTER_PER_DAY,
        ...room(result.chapter, INVITE_EMAILS_PER_CHAPTER_PER_DAY),
      },
      {
        who: 'inviter' as const,
        limit: INVITE_EMAILS_PER_INVITER_PER_DAY,
        ...room(result.inviter, INVITE_EMAILS_PER_INVITER_PER_DAY),
      },
    ];
    // The ceiling that frees up last is the one the sender waits on. Neither
    // is over by this clock only when the database's count landed a moment
    // apart from it; a minute is then the honest wait.
    const binding = ceilings
      .filter((c): c is typeof c & { roomAt: Date } => c.roomAt !== null)
      .sort((a, b) => b.roomAt.getTime() - a.roomAt.getTime())[0] ?? {
      ...ceilings[0],
      roomAt: new Date(now.getTime() + 60_000),
    };
    throw new HttpException(
      {
        code: INVITE_EMAIL_LIMIT_CODE,
        message: emailInviteLimitMessage(binding, needed, now),
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  /**
   * A new invite that reached an address replaces that address's older
   * pending ones, so resending never leaves two live links for one person
   * (spec/behavior/members.md § Invite Flow). An address whose new email
   * failed keeps its older invite, which may be the one that arrived. Only
   * an invite the sender could revoke is replaced (#4546): a chair's resend
   * never retires the President's Treasurer invite to the same address. Best
   * effort: the new invites are already out, so a failure here is logged, not
   * thrown.
   */
  private async replaceOlderInvites(
    chapterId: string,
    visible: (invite: Invite) => boolean,
    delivered: string[],
    newIds: Set<string>,
  ): Promise<void> {
    if (delivered.length === 0) return;
    const addresses = new Set(delivered.map((email) => email.toLowerCase()));
    try {
      const older = (await this.inviteRepo.findByChapter(chapterId)).filter(
        (invite) =>
          visible(invite) &&
          !newIds.has(invite.id) &&
          !invite.used_at &&
          !!invite.email &&
          addresses.has(invite.email.toLowerCase()),
      );
      await this.inviteRepo.revokePending(older.map((invite) => invite.id));
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        'Failed to revoke older invites after a resend',
        error,
      );
    }
  }

  /**
   * The invite behind `token`, if it can still be redeemed. Gone (410) for a
   * token that never existed, was used, or expired: the join screens treat
   * all three as a dead link (`joinErrorCopy`).
   */
  private async findLiveInvite(token: string): Promise<ResolvedInviteToken> {
    // Either kind of token (#6560): a member's copy of a chapter link opens
    // its parent, so the parent's used, revoked and expired states decide.
    const resolved = await resolveInviteToken(this.inviteRepo, token);
    if (!resolved) throw new GoneException('Invite not found');
    const { invite } = resolved;
    if (invite.used_at) throw new GoneException('Invite already used');
    if (new Date(invite.expires_at) < new Date())
      throw new GoneException('Invite expired');
    return resolved;
  }

  /**
   * The invite's own role, as the redeem resolves it ({@link inviteRoleIn}:
   * by id, or by name for an invite without one). The fallback is the
   * seeded Everyone role, which resolves by `system_key`: a chapter that
   * relabelled it would otherwise leave redeemers with no role at all.
   */
  private async resolveRedeemRole(invite: Invite) {
    const { role, extras, refusal } = await this.resolveRedeemRoles(invite);
    return { role, extras, refused: refusal !== null };
  }

  /**
   * The role a redeem grants, plus every role id the new membership starts
   * with: the invite's role, then the chapter's Everyone role, the floor
   * every member holds (Paul, 2026-11-21). Nothing else: a join into a role
   * that carries no access lands with the directory and the channels open to
   * the whole chapter, and an officer gives the base role. Until 2026-11-21 a
   * role carrying no `members:view` came with the old Member role, which
   * landed the joiner as a full member.
   *
   * Then the invite's other roles (#8315), each checked as the invite's own
   * role is, against its sender's reach now ({@link grantedExtraRoles}). One
   * that no longer passes (deleted, made a base role, given `*`, or out of a
   * demoted sender's reach) is dropped, not refused: the join still lands
   * with the invite's own role, and an officer can give the rest.
   */
  private async resolveRedeemRoles(invite: Invite) {
    // The inviter's reach as it stands now, not when they sent the invite
    // (Paul, 2026-11-16, #1830): an officer demoted since can't bring someone
    // in at the rank they lost. One read of the chapter's roles serves both.
    const context = await this.rbac.getRankContext(
      invite.chapter_id,
      invite.created_by,
    );
    const everyone = everyoneRoleOf(context);
    // A role deleted since the invite was sent grants the Everyone role. One
    // renamed since still grants itself (#7613).
    const role = inviteRoleIn(context, invite) ?? everyone;
    // Fails closed: an invite for a role carrying `*`, or one its sender can
    // no longer grant, joins nobody, rather than quietly joining as Everyone.
    // A sender who has since left the chapter or lost `members:invite` can no
    // longer invite anyone, the Everyone role included.
    const senderCanInvite =
      context.reach.wildcard ||
      context.reach.permissions.has(SystemPermissions.MEMBERS_INVITE);
    const refusal = senderCanInvite
      ? inviteRefusal(context, role)
      : 'The sender of this invite can no longer invite members.';
    if (!role) {
      return { role, extras: [] as Role[], roleIds: [] as string[], refusal };
    }
    const extras = senderCanInvite
      ? grantedExtraRoles(context, invite, role)
      : [];
    const roleIds = [role.id];
    if (everyone && everyone.id !== role.id) roleIds.push(everyone.id);
    roleIds.push(...extras.map((extra) => extra.id));
    return { role, extras, roleIds, refusal };
  }

  /**
   * What an invite is for, without using it up (#3352): the chapter, who sent
   * it and the role it grants, for the join screen's confirm card. It checks
   * only what makes a token dead (410, as redeem does); the subscription lock,
   * the Terms and an existing membership are the redeem's to answer, with the
   * errors the join screens already handle.
   *
   * Signed-in only, like redeem: the token is the secret, and the caller is
   * about to redeem it, so it learns nothing it wouldn't on joining. A POST
   * so the token rides in the body, not in a URL that access logs keep.
   */
  async preview(token: string): Promise<InvitePreview> {
    const { invite } = await this.findLiveInvite(token);
    const described = await this.describe(invite);
    // A chapter deleted under a live invite: as dead as the link gets.
    if (!described) throw new GoneException('Invite not found');
    // One the redeem would refuse (#1830) says so now, with the redeem's own
    // refusal, rather than offering a Join that can't work.
    if (described.refused) throw inviteRoleOutOfReach();
    return described.preview;
  }

  /**
   * What an invite link shows before anyone signs in (#5625): the chapter, who
   * sent it, the role, and whether it still works. Unlike {@link preview} it
   * needs no account: the token is an unguessable secret, and whoever holds a
   * live one could join with it, so the card tells them nothing joining
   * wouldn't.
   *
   * A dead link answers too, so the screen can still name the chapter and the
   * sender to ask for a new one, but with less: no member count and no role,
   * which only a working link earns, and nothing at all once the invite is
   * more than {@link DEAD_INVITE_DETAILS_DAYS} days old. Not found (404) for
   * that, for a token that never existed, and for one whose chapter is gone.
   * The member count is cosmetic, so a failed count reads as none rather than
   * failing the card.
   */
  async details(token: string, now = new Date()): Promise<InviteDetails> {
    return (await this.cardFacts(token, now)).details;
  }

  /**
   * {@link details}, plus what the invite card draws beside it (#6560):
   * whose seat-saving it is (`sharerUserId`) and whether the link is live,
   * which is what earns the house its faces (`InviteCardService`).
   *
   * The sharer is the member whose copy of a chapter link the token is, or
   * the sender of a personal invite, and only while they are still in the
   * chapter. A chapter link nobody shared, and a copy whose member has left,
   * have none: the chapter's mark stands in.
   */
  async cardFacts(
    token: string,
    now = new Date(),
  ): Promise<{
    details: InviteDetails;
    live: boolean;
    sharerUserId: string | null;
  }> {
    const resolved = await resolveInviteToken(this.inviteRepo, token);
    if (!resolved) throw new NotFoundException('Invite not found');
    const { invite } = resolved;
    const described = await this.describe(invite);
    if (!described) throw new NotFoundException('Invite not found');
    const state = linkState(invite, described, now);
    const live = state === 'live';
    // A member's copy was sent when it was made, not when the officer made
    // the chapter link it copies (#6560): the card's date and the dead-link
    // cutoff both count from there.
    const sentAt = resolved.share?.created_at ?? invite.created_at;
    // A locked link still works once the chapter is restored, so it is not
    // dead and keeps answering.
    if (
      !live &&
      state !== 'locked' &&
      now.getTime() - new Date(sentAt).getTime() >
        DEAD_INVITE_DETAILS_DAYS * DAY_MS
    ) {
      throw new NotFoundException('Invite not found');
    }
    let memberCount = 0;
    if (live) {
      try {
        memberCount = await this.memberRepo.countByChapter(invite.chapter_id);
      } catch {
        // Cosmetic: the card reads without a count rather than not at all.
      }
    }
    // Cosmetic too: a failed read loses the sharer, and the mark stands in.
    const sharerUserId = await this.sharerOf(resolved).catch(
      (error: unknown) => {
        logThrowable(
          this.logger,
          'warn',
          `Could not read who shared an invite (chapter ${invite.chapter_id})`,
          error,
        );
        return null;
      },
    );
    return {
      details: {
        ...described.preview,
        role: live ? described.preview.role : null,
        extra_roles: live ? described.preview.extra_roles : [],
        state,
        chapter_id: invite.chapter_id,
        member_count: memberCount,
        sent_at: sentAt,
      },
      live,
      sharerUserId,
    };
  }

  /**
   * Whose link this is, as the card names them (#6560), by `users.id`: the
   * member whose copy of a chapter link it is, or a personal invite's
   * sender, and only while they are in the invite's chapter. Null for a
   * chapter link nobody shared.
   */
  private async sharerOf({
    invite,
    share,
  }: ResolvedInviteToken): Promise<string | null> {
    if (share) return this.verifiedSharerOf(share);
    if (invite.reusable) return null;
    const sender = await this.memberRepo.findByUserAndChapter(
      invite.created_by,
      invite.chapter_id,
    );
    return sender ? invite.created_by : null;
  }

  /**
   * The verified sharer of a member's copy of a chapter link (#6560), by
   * `users.id`: the member who shared it, only while that membership is still
   * in the copy's chapter. Null once they have left (`shared_by` is cleared)
   * or the membership is another chapter's. The one check both the card
   * ({@link sharerOf}) and the join notice ({@link shareSenderOf}) make.
   */
  private async verifiedSharerOf(
    share: Pick<InviteShare, 'shared_by' | 'chapter_id'>,
  ): Promise<string | null> {
    if (!share.shared_by) return null;
    const member = await this.memberRepo.findById(share.shared_by);
    return member && member.chapter_id === share.chapter_id
      ? member.user_id
      : null;
  }

  /**
   * The caller's own copy of the chapter link (#6560,
   * `GET /v1/invites/chapter-link/mine`): any member can pass the chapter's
   * link on, and the person who opens their copy sees who saved them a seat.
   * The copy is of the live link for the chapter's default invite role
   * (`resolveInviteRoleName`) alone, made the first time it is asked for and
   * the same one after. Never of a link that gives other roles too (#8315):
   * any member may pass this copy on, so it grants nothing a member couldn't
   * already see everyone hold. Null when there is no such link to copy: none was made,
   * it expired or was turned off, or its sender can no longer grant its role
   * (the redeem would refuse it). Only an officer makes the link itself.
   */
  async findMyChapterLinkShare(
    chapterId: string,
    memberId: string,
    now = new Date(),
  ): Promise<{ token: string; role: string; expires_at: string } | null> {
    const [links, defaultRoleName] = await Promise.all([
      this.inviteRepo.findChapterLinks(chapterId),
      this.resolveInviteRoleName(chapterId).catch(() => null),
    ]);
    if (!defaultRoleName) return null;
    const live = links.filter(
      (link) =>
        link.chapter_id === chapterId &&
        !link.used_at &&
        !link.revoked_at &&
        new Date(link.expires_at) > now,
    );
    if (live.length === 0) return null;
    const roles = await this.roleRepo.findByChapter(chapterId);
    const defaultRole = roles.find((role) => role.name === defaultRoleName);
    // By the role it grants, as `createChapterLink` finds a role's link: the
    // id when the link carries one, its stored name otherwise (#7613).
    const parent = live.find(
      (link) =>
        (link.extra_role_ids ?? []).length === 0 &&
        (link.role_id
          ? link.role_id === defaultRole?.id
          : link.role === defaultRoleName),
    );
    if (!parent) return null;
    const { role, refusal } = await this.resolveRedeemRoles(parent);
    if (refusal || !role) return null;
    const share = await this.inviteRepo.findOrCreateShare(
      chapterId,
      parent.id,
      memberId,
      randomUUID(),
    );
    return {
      token: share.token,
      role: role.name,
      expires_at: parent.expires_at,
    };
  }

  /**
   * "Ask for a new link" from a dead invite (#5625): tells the invite's sender,
   * by push and in the app, who is asking and for which chapter, so they can
   * send a fresh one. Signed-in only, so the sender sees a real name. A live
   * invite needs no asking (409, use it), and neither does someone already in
   * the chapter (409). A sender who has since left the chapter is not told:
   * `notifyMembers` trusts its caller on membership, so it is checked here, and
   * the caller hears it as sent either way. The route allows a few asks an
   * hour per account (`ThrottlePersonalNudge`), because each one pushes a
   * person who never asked to hear from the caller.
   */
  async askForNewLink(token: string, userId: string): Promise<void> {
    // A member's copy asks its parent's sender (#6560): the officer who can
    // make a new link.
    const resolved = await resolveInviteToken(this.inviteRepo, token);
    if (!resolved) throw new NotFoundException('Invite not found');
    const { invite } = resolved;
    const [described, membership, asker, senderMembership] = await Promise.all([
      this.describe(invite),
      this.memberRepo.findByUserAndChapter(userId, invite.chapter_id),
      this.userRepo.findById(userId),
      this.memberRepo.findByUserAndChapter(
        invite.created_by,
        invite.chapter_id,
      ),
    ]);
    if (!described) throw new NotFoundException('Invite not found');
    if (membership) {
      throw new ConflictException({
        code: 'invite.already_member',
        message: "You're already in this chapter.",
      });
    }
    const state = linkState(invite, described, new Date());
    if (state === 'live') {
      throw new ConflictException({
        code: 'invite.still_live',
        message: 'This invite still works. Use it to join.',
      });
    }
    if (!senderMembership) return;
    const name = asker?.display_name?.trim() || 'Someone';
    const chapter = described.preview.chapter_name;
    const locked = state === 'locked';
    await this.notificationService.notifyMembers(
      invite.chapter_id,
      [invite.created_by],
      locked
        ? {
            title: `${name} tried to join with your invite`,
            body: `${chapter} isn't taking new members while its subscription is inactive. Once it's restored, the same link works.`,
            priority: 'NORMAL',
            category: 'members',
            data: { target: { screen: 'members' }, memberUserId: userId },
          }
        : {
            title: `${name} asked for a new invite`,
            body: `The link you sent them to ${chapter} no longer works. Send a new one from Invite members.`,
            priority: 'NORMAL',
            category: 'members',
            data: { target: { screen: 'members' }, memberUserId: userId },
          },
    );
  }

  /**
   * The confirm card's facts for one live invite, or null when its chapter is
   * gone. Shared by `preview` and `findPendingForVerifiedEmail`.
   */
  private async describe(invite: Invite): Promise<{
    preview: InvitePreview;
    refused: boolean;
    locked: boolean;
  } | null> {
    const [chapter, inviter, { role, extras, refused }] = await Promise.all([
      this.chapterRepo.findById(invite.chapter_id),
      this.userRepo.findById(invite.created_by),
      this.resolveRedeemRole(invite),
    ]);
    if (!chapter) return null;
    const preview: InvitePreview = {
      chapter_name: chapter.name,
      university: chapter.university,
      mark_text: chapterCardMarkText(chapter),
      accent_color: chapter.accent_color,
      invited_by: inviter?.display_name ?? null,
      role: shownInviteRole(role),
      extra_roles: extras.map((extra) => extra.name),
      expires_at: invite.expires_at,
    };
    return { preview, refused, locked: isSubscriptionHardLocked(chapter) };
  }

  /**
   * The invites waiting for the caller, found by their address rather than by
   * a link (#3776): every pending invite (not used, revoked or expired) that
   * was emailed to `verifiedEmail`, minus chapters the caller already belongs
   * to, newest first, each with its token so the join screen can redeem it.
   *
   * `verifiedEmail` must be the address Supabase Auth has verified for the
   * caller (`verifiedEmailOf`), never one the client names: the token is the
   * whole credential at redeem, so handing it out is safe only to whoever
   * already proved they read that inbox, the one place the invite email went.
   * With no verified address the answer is empty.
   */
  async findPendingForVerifiedEmail(
    verifiedEmail: string | null,
    userId: string,
  ): Promise<PendingInvite[]> {
    const email = verifiedEmail?.trim();
    if (!email) return [];
    const invites = await this.inviteRepo.findPendingByEmail(email, new Date());
    if (invites.length === 0) return [];
    const memberships = await this.memberRepo.findByUser(userId);
    const joined = new Set(memberships.map((m) => m.chapter_id));
    const candidates = invites.filter(
      (invite) => !joined.has(invite.chapter_id),
    );
    const described = await Promise.all(
      candidates.map(async (invite) => ({
        invite,
        described: await this.describe(invite),
      })),
    );
    // One card per chapter: the newest invite the redeem would honour wins.
    // Sending again revokes the older one (`replaceOlderInvites`), but two
    // officers can each send one, and a newer one the redeem would refuse
    // (#1830) must not hide an older one that works.
    const seen = new Set<string>();
    const rows: PendingInvite[] = [];
    for (const { invite, described: row } of described) {
      if (!row || row.refused || seen.has(invite.chapter_id)) continue;
      seen.add(invite.chapter_id);
      rows.push({
        ...row.preview,
        chapter_id: invite.chapter_id,
        token: invite.token,
      });
    }
    return rows;
  }

  /**
   * Bind the *current* user to this token. Invite email is not matched against
   * `users.email`, so Apple Hide My Email / `privaterelay.appleid.com` still
   * joins when the member opens the invite after signing in.
   *
   * `acceptTerms` is the join screen's Terms checkbox (#2302). A user who has
   * not accepted the current Terms must tick it, or the join is refused with
   * `legal.acceptance_required` and the token is left unconsumed. A user who
   * already accepted this version joins without it.
   *
   * `existingMemberCheck` is the join screens' "Already a member?" (#5775):
   * when set, a chapter member who looks like the caller under another account
   * (`findPossibleExistingMember`) refuses the join with 409
   * `invite.possible_existing_member`, before the token is claimed, and the
   * screen offers signing in another way or joining anyway, which redeems
   * again without it. `verifiedEmail` is the caller's address as Supabase Auth
   * verified it (`verifiedEmailOf`), never one the client names.
   */
  async redeem(
    token: string,
    userId: string,
    acceptTerms = false,
    existingMemberCheck: { verifiedEmail: string | null } | null = null,
  ): Promise<{ chapterId: string; memberId: string }> {
    const { invite, share } = await this.findLiveInvite(token);

    const existingMember = await this.memberRepo.findByUserAndChapter(
      userId,
      invite.chapter_id,
    );
    if (existingMember)
      throw new ConflictException('Already a member of this chapter');

    // The chapter that matters here is the INVITE's, which `ChapterGuard`
    // never sees — it resolves the caller's active chapter, and a brand-new
    // user has none — so the subscription lock is evaluated here (#1546).
    // `spec/behavior/data-retention.md`: a canceled chapter cannot gain
    // members. Minting already stops the moment a chapter lapses; this closes
    // the 24h window in which a token minted before the lapse could still add
    // one. Checked BEFORE the atomic claim so the token is not consumed: the
    // chapter may recover inside the token's lifetime, and the same link then
    // works. 403 rather than the token-terminal 410 for the same reason —
    // nothing is wrong with the invite, and the copy should say what is. And
    // AFTER the duplicate-membership check: a member of a locked chapter who
    // opens a still-valid link needs the 409 the join screens special-case
    // ("open it from your chapter list"), not advice to wait for a restore.
    const chapter = await this.chapterRepo.findById(invite.chapter_id);
    if (chapter && isSubscriptionHardLocked(chapter)) {
      throw new ForbiddenException({
        code:
          chapter.subscription_status === 'canceled'
            ? 'chapter.subscription.canceled'
            : 'chapter.subscription.write_locked',
        message:
          "This chapter isn't accepting new members right now: its subscription is inactive. Ask a chapter officer to restore it, then use this invite again.",
      });
    }

    // Every member agrees to the Terms before they can post (#2302, Guideline
    // 1.2). After the token and lock checks, so a dead link or a locked
    // chapter answers with what is actually wrong rather than asking for a
    // checkbox; before the claim, so a refusal leaves the token usable.
    await this.legalAcceptance.requireOrAccept(userId, acceptTerms);

    // Before the claim, so a roles outage does not consume the token (#1863),
    // and a refusal leaves it for an officer to revoke.
    const { roleIds, refusal } = await this.resolveRedeemRoles(invite);
    if (refusal) throw inviteRoleOutOfReach();

    // Last before the claim, so every refusal above answers with what is
    // actually wrong, and a warning leaves the token for "Join as a new
    // member" (#5775).
    if (existingMemberCheck) {
      const message = await this.possibleExistingMember(
        userId,
        invite.chapter_id,
        chapter?.name ?? 'this chapter',
        existingMemberCheck.verifiedEmail,
      );
      if (message) {
        throw new ConflictException({
          code: POSSIBLE_EXISTING_MEMBER_CODE,
          message,
        });
      }
    }

    // A chapter link (#3353) is never claimed: the next person joins with it
    // too. Turning it off sets `used_at`, which `findLiveInvite` refuses.
    let claimedAt: string | null = null;
    if (!invite.reusable) {
      claimedAt = await this.inviteRepo.markUsedAtomically(invite.id);
      if (!claimedAt) throw new GoneException('Invite already used');
    }

    let member: Awaited<ReturnType<IMemberRepository['create']>>;
    try {
      member = await this.memberRepo.create({
        user_id: userId,
        chapter_id: invite.chapter_id,
        role_ids: roleIds,
        joined_via_invite_id: invite.id,
        // Who shared the copy it came by (#6560), so they are told who joined.
        ...(share ? { joined_via_share_id: share.id } : {}),
      });
    } catch (error) {
      // The claim is not redemption yet: spec/behavior/onboarding.md sets
      // used_at on a successful redeem. Release so a failed insert does not
      // 410 the same token (#1863). Skip the release if a membership row is
      // already there — create() can throw after the insert committed, and
      // releasing then would let a second redeemer join on the same token.
      // Match this claim's used_at, so a revoke that landed inside this window
      // (it overwrites used_at) stays revoked. A lookup or release failure
      // must not hide `error`.
      let membershipLanded = false;
      try {
        membershipLanded = Boolean(
          await this.memberRepo.findByUserAndChapter(userId, invite.chapter_id),
        );
      } catch (lookupError) {
        logThrowable(
          this.logger,
          'warn',
          'Failed to check membership after invite redeem insert error; leaving claim in place',
          lookupError,
        );
        membershipLanded = true;
      }
      if (!membershipLanded && claimedAt) {
        try {
          await this.inviteRepo.releaseClaim(invite.id, claimedAt);
        } catch (releaseError) {
          reportCaughtFailure(this.logger, {
            level: 'error',
            site: 'invite-redeem-claim-release-failed',
            message: 'Failed to release invite after membership insert failed',
            error: releaseError,
          });
        }
      }
      throw error;
    }

    // Funnel step 3 (#267) — the chapter's first *successful* redemption, which
    // is the point where it stops being one founder and starts being a chapter.
    // Placed after `markUsedAtomically` and the member insert so an expired,
    // already-claimed, or duplicate-membership attempt never counts.
    await this.activation.record(
      invite.chapter_id,
      'activation-first-invite-redeemed',
    );

    // The "<name> joined" notices wait for the name (#5627): the member's
    // first finish of onboarding sends them (`announceJoin`), so nobody is
    // told "welcome.email joined" or "A new member joined".

    await this.joinBidClass(invite, member);

    return { chapterId: invite.chapter_id, memberId: member.id };
  }

  /**
   * A bid's seat redeemed (#6561): the new member joins the class the bid was
   * extended into, whichever way they came in (the bid itself, or an older
   * build's join screen listing the seat to their verified address). The
   * system's own write, so an officer's rank rules don't apply. Never throws:
   * a failure costs the class, which an officer can set, never the join.
   */
  private async joinBidClass(
    invite: Invite,
    member: { id: string; order_number?: number | null },
  ): Promise<void> {
    if (invite.reusable || !invite.email) return;
    try {
      const bid = await this.bidRepo.findBySeatInvite(invite.id);
      if (!bid?.pledge_class_id || bid.chapter_id !== invite.chapter_id) return;
      await this.pledgeClassRepo.assignMembers(invite.chapter_id, [
        {
          member_id: member.id,
          pledge_class_id: bid.pledge_class_id,
          order_number: member.order_number ?? null,
        },
      ]);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `A bid's new member was not put in their class (invite ${invite.id})`,
        error,
      );
    }
  }

  /**
   * The "Already a member?" line for a caller who may be in the chapter under
   * another account (#5775), or null. A warning, not a gate: when the members
   * can't be read, the join goes ahead as it did before the check existed. The
   * line names the member and the chapter, nothing else, and only the person
   * joining reads it.
   */
  private async possibleExistingMember(
    userId: string,
    chapterId: string,
    chapterName: string,
    verifiedEmail: string | null,
  ): Promise<string | null> {
    try {
      const [joiner, members] = await Promise.all([
        this.userRepo.findById(userId),
        this.memberRepo.findChapterMemberIdentities(chapterId),
      ]);
      const ids = members.map((m) => m.user_id);
      // Sign-in addresses always (they tell a member's stand-in name from a
      // real one); school addresses only when there is a verified one to match.
      const [contacts, schoolEmails] = await Promise.all([
        this.userRepo.findContactsByIds(ids),
        verifiedEmail
          ? this.schoolRepo.findLiveVerifiedEmailsByUsers(ids)
          : Promise.resolve(new Map<string, string[]>()),
      ]);
      const signInEmail = new Map(contacts.map((c) => [c.id, c.email]));
      const match = findPossibleExistingMember(
        {
          display_name: joiner?.display_name ?? null,
          email: joiner?.email ?? null,
          verified_email: verifiedEmail,
        },
        members.map((m) => ({
          user_id: m.user_id,
          display_name: m.display_name,
          email: signInEmail.get(m.user_id) ?? null,
          school_emails: schoolEmails.get(m.user_id) ?? [],
        })),
      );
      return match ? possibleExistingMemberMessage(match, chapterName) : null;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'invite-redeem-existing-member-check-failed',
        message: 'Could not check for an existing member; joining anyway',
        error,
      });
      return null;
    }
  }

  /**
   * Tell the chapter who joined (#5627; Paul, 2026-11-19: the notice goes out
   * after the name step saves). Called once, when a member who came in by an
   * invite first finishes onboarding (`MemberService.updateOnboarding`), so
   * the push carries the name they just gave. It used to go out at redeem,
   * before the member had named themselves. A member who never finishes
   * onboarding is never announced; their membership is no different.
   *
   * Never throws: a failure costs the notice, not the member's finish.
   */
  async announceJoin(member: {
    user_id: string;
    chapter_id: string;
    joined_via_invite_id: string | null;
    /** The member's copy of a chapter link it came by (#6560), if any. */
    joined_via_share_id?: string | null;
    /** Their roles at the finish, to say when they hold no base role. */
    role_ids: readonly string[];
  }): Promise<void> {
    if (!member.joined_via_invite_id) return;
    const userId = member.user_id;
    const chapterId = member.chapter_id;
    const invite = await this.inviteRepo
      .findById(member.joined_via_invite_id)
      .catch((error: unknown) => {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'invite-redeem-new-member-notify-failed',
          message: `Failed to read the invite for the member-joined notification (chapter ${chapterId})`,
          error,
        });
        return null;
      });
    if (!invite || invite.chapter_id !== chapterId) return;
    // The name is a nicety: a failed read costs the name, not the push.
    const joiner = await this.userRepo
      .findByIds([userId])
      .then(([user]) => user)
      .catch(() => undefined);
    const name = joiner?.display_name?.trim();
    // `memberUserId` is who joined, a `users.id`, so the in-app list draws
    // their picture and their name's colour (#4346). Not `senderId`: that key
    // means a chat sender, and a block withholds rows by it. Not `memberId`,
    // which means a `members.id`.
    const data = { target: { screen: 'members' }, memberUserId: userId };
    // A joiner holding none of New Member, Actives and Alumni waits on an
    // officer for one (#5802), so both notices say so: the inviter's too,
    // since the inviter is often the one officer who gives roles. A failed
    // roles read keeps the plain lines rather than costing the pushes.
    const needsBase = await this.roleRepo
      .findByChapter(chapterId)
      .then((roles) => needsBaseRole(roles, member.role_ids))
      .catch((error: unknown) => {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'invite-member-joined-base-role-read',
          message: `Could not read roles for the member-joined notice (chapter ${chapterId})`,
          error,
        });
        return false;
      });
    // Whoever sent the invite hears it as theirs (#5625, Paul 2026-11-19: "not
    // the biggest fan of these DMs"). It used to arrive as a Frapp message
    // inside a DM with the new member, a conversation neither had started,
    // which the new member also found waiting as their first DM. A
    // notification is where "your invite was used" belongs; saying hi is the
    // inviter's own choice, from the member's profile.
    // Only while they're still in the chapter: removing a member leaves the
    // invites they sent working, and the notice names the new member.
    // A join by a member's copy of the chapter link (#6560) is that member's
    // to hear about, not the officer's who made the link; a copy whose member
    // has left tells no one in their place. `shareSenderOf` already checked
    // they're still in. Any member can share a copy, but only the members
    // `MEMBER_JOINED_AUDIENCE` names see the `members` switch this notice
    // goes out on, so a sharer outside it isn't pushed: they'd have no way to
    // turn it off (notifications.md § Who can turn what off).
    const holders = this.rbac.findUserIdsWithAnyPermissions(
      chapterId,
      MEMBER_JOINED_AUDIENCE,
    );
    // Handled where it's awaited; this keeps a failed read from surfacing as
    // unhandled while the sender is still being read.
    holders.catch(() => undefined);
    let inviterId: string | null;
    if (member.joined_via_share_id) {
      const sharer = await this.shareSenderOf(
        chapterId,
        member.joined_via_share_id,
      );
      inviterId =
        sharer !== null &&
        sharer !== userId &&
        (await holders.then(
          (ids) => ids.includes(sharer),
          () => false,
        ))
          ? sharer
          : null;
    } else {
      const sender = invite.created_by;
      const stillIn =
        sender !== userId &&
        (await this.memberRepo
          .findByUserAndChapter(sender, chapterId)
          .then(Boolean)
          .catch(() => false));
      inviterId = stillIn ? sender : null;
    }
    const sends: Promise<unknown>[] = [];
    if (inviterId) {
      sends.push(
        this.notificationService.notifyMembers(chapterId, [inviterId], {
          title: inviterNoticeTitle(name, invite.reusable),
          body: needsBase
            ? NO_BASE_ROLE_JOIN_BODY
            : 'Say hi from their profile in Members.',
          priority: 'NORMAL',
          category: 'members',
          data,
        }),
      );
    }
    // Named, and not sent to the member who just joined: "A new member has
    // joined the chapter" told everyone nothing, the joiner included
    // (notifications.md § What a push says). Sent only to the members who can
    // act on a join (#3656), on the `members` category, whose switch
    // `@repo/validation` shows to exactly this audience (#4008). Its own
    // promise, so a failed roster read never costs the inviter their notice.
    sends.push(
      (async () => {
        const recipients = (await holders).filter(
          (id) => id !== userId && id !== inviterId,
        );
        if (recipients.length === 0) return;
        await this.notificationService.notifyMembers(chapterId, recipients, {
          title: name ? `${name} joined` : 'A new member joined',
          body: needsBase
            ? NO_BASE_ROLE_JOIN_BODY
            : 'New member of the chapter',
          priority: 'NORMAL',
          category: 'members',
          data,
        });
      })(),
    );
    // Settled, not raced: each failure is reported on its own, and one never
    // hides another.
    for (const result of await Promise.allSettled(sends)) {
      if (result.status === 'rejected') {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'invite-redeem-new-member-notify-failed',
          message: `Failed to send the member-joined notification (chapter ${chapterId})`,
          error: result.reason,
        });
      }
    }
  }

  /**
   * The `users.id` of the member who shared copy `shareId` (#6560), or null
   * when the copy, or its member, is gone. A failed read is null too: it
   * costs the sharer's notice, never the officers'.
   */
  private async shareSenderOf(
    chapterId: string,
    shareId: string,
  ): Promise<string | null> {
    try {
      const share = await this.inviteRepo.findShareById(chapterId, shareId);
      return share ? await this.verifiedSharerOf(share) : null;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'invite-member-joined-sharer-read',
        message: `Could not read who shared the link a member joined with (chapter ${chapterId})`,
        error,
      });
      return null;
    }
  }

  /**
   * The chapter's invites, newest first, each with its status (#3607), so
   * clients read one field rather than inferring revoked from `used_at`.
   * `created_by` and `chapter_id` stay server-side: the list is the inviter's
   * view of who was asked, not an audit of who asked. Only the invites the
   * caller could have sent are listed ({@link inviteVisibility}): each row
   * carries its link, and a lower officer never gets a higher one's.
   */
  async findByChapter(
    chapterId: string,
    viewerUserId: string,
  ): Promise<InviteListItem[]> {
    const now = new Date();
    const [invites, { visible, current }] = await Promise.all([
      this.inviteRepo.findByChapter(chapterId),
      this.inviteVisibility(chapterId, viewerUserId),
    ]);
    // The chapter link has its own place on the screen
    // (`GET /v1/invites/chapter-link`): this list is who was asked.
    return invites
      .filter((invite) => !invite.reusable && visible(invite))
      .map((invite) => toListItem(current(invite), now));
  }

  /**
   * Directory's Invited list (#6449): the invites the caller may see that
   * are still joinable, and who joined or whose invite ran out in the last
   * two weeks, each with who sent it. Unlike {@link findByChapter} it holds
   * the chapter links too, and a row per person who joined with one.
   */
  async findInvited(
    chapterId: string,
    viewerUserId: string,
    now: Date = new Date(),
  ): Promise<InvitedList> {
    const [invites, { visible, current }, members] = await Promise.all([
      this.inviteRepo.findByChapter(chapterId),
      this.inviteVisibility(chapterId, viewerUserId),
      this.memberRepo.findByChapter(chapterId),
    ]);
    const list = buildInvitedList({
      invites: invites.filter(visible).map(current),
      members,
      now,
    });
    // Names for the people on the list only, not everyone who ever joined.
    return nameInvitedList(
      list,
      await displayNamesById(this.userRepo, invitedListUserIds(list)),
    );
  }

  async revoke(id: string, chapterId: string, userId: string): Promise<void> {
    const [invite, { visible }] = await Promise.all([
      this.inviteRepo.findById(id),
      this.inviteVisibility(chapterId, userId),
    ]);

    // An invite ranked above the caller is not listed for them, so it is not
    // found here either (#4546).
    if (!invite || invite.chapter_id !== chapterId || !visible(invite)) {
      throw new NotFoundException('Invite not found');
    }

    if (invite.used_at) {
      throw new BadRequestException('Invite has already been used');
    }

    // A redeem racing this write may still land its membership; the revoke
    // wins the token either way, so a failed redeem can't reopen it.
    await this.inviteRepo.markRevoked(id);
  }
}

/**
 * What a joiner reads when the invite's role is out of its sender's reach
 * (#1830): the President's, or one ranked at or above the sender's roles now.
 */
const INVITE_REDEEM_REFUSAL =
  "This invite is for a role its sender can't give. Ask an officer for a new invite.";

/** The 403 preview and redeem answer for such an invite. */
function inviteRoleOutOfReach(): ForbiddenException {
  return new ForbiddenException({
    code: 'invite.role_out_of_reach',
    message: INVITE_REDEEM_REFUSAL,
  });
}

/**
 * The invite rule (`inviteRefusal`, #4071, #1830) at create: the President's
 * role never, and otherwise only a role ranked below the inviter whose
 * permissions they hold. A chapter default the inviter can't reach gives way
 * to the Everyone role before this check (`InviteService.resolveInviteRole`).
 */
function assertInviteRoleWithinReach(context: RankContext, role: Role): void {
  const refusal = inviteRefusal(context, role);
  if (refusal) throw new ForbiddenException(refusal);
}

/**
 * The chapter's role named `roleName`, which a new invite stores by id and
 * name; refuses (400) a name the chapter has no role for (#1830).
 */
function existingInviteRole(context: RankContext, roleName: string): Role {
  const role = context.roles.find((candidate) => candidate.name === roleName);
  if (role) return role;
  throw new BadRequestException({
    code: 'invite.role_unknown',
    message: `This chapter has no role named "${roleName}".`,
  });
}

/**
 * The other roles a new invite gives beside `primary` (#8315), from the names
 * the caller sent: deduplicated, at most {@link MAX_INVITE_EXTRA_ROLES}, each
 * one of the chapter's roles (400 `invite.role_unknown`, as for the invite's
 * own role), never Everyone, a base role or `primary` itself (400
 * `invite.extra_role_invalid`), and within the caller's reach as the invite's
 * own role must be (403, `inviteRefusal`).
 */
function resolveExtraRoles(
  context: RankContext,
  primary: Role,
  requested: readonly string[] | undefined,
): Role[] {
  if (!requested || requested.length === 0) return [];
  const names = [...new Set(requested.map((name) => name.trim()))];
  if (names.length > MAX_INVITE_EXTRA_ROLES) {
    throw new BadRequestException({
      code: 'invite.extra_roles_too_many',
      message: `An invite can give at most ${MAX_INVITE_EXTRA_ROLES} roles beside its own.`,
    });
  }
  return names.map((name) => {
    const role = existingInviteRole(context, name);
    const refusal = extraRoleRefusal(context, role, primary);
    if (refusal?.kind === 'invalid') {
      throw new BadRequestException({
        code: 'invite.extra_role_invalid',
        message: refusal.message,
      });
    }
    if (refusal) throw new ForbiddenException(refusal.message);
    return role;
  });
}

/**
 * The chapter's roles among `invite`'s other roles (#8315), in the chapter's
 * own role order (a link stores them sorted by id), each once. An id that
 * names no role in this read (a role deleted since) is left out. Ids compare
 * lower-cased, as the guard's do.
 */
function extraRolesIn(
  context: RankContext,
  invite: Pick<Invite, 'extra_role_ids'>,
): Role[] {
  const ids = new Set(
    (invite.extra_role_ids ?? []).map((id) => id.toLowerCase()),
  );
  return context.roles.filter((role) => ids.has(role.id.toLowerCase()));
}

/** Whether two lists of role ids hold the same ids, in any order. */
function sameIds(
  left: readonly string[] | null | undefined,
  right: readonly string[],
): boolean {
  const a = new Set((left ?? []).map((id) => id.toLowerCase()));
  const b = new Set(right.map((id) => id.toLowerCase()));
  return a.size === b.size && [...a].every((id) => b.has(id));
}

/**
 * The other roles a redeem grants (#8315): those of {@link extraRolesIn} that
 * still pass the create rule (`extraRoleRefusal`) against `context`, the
 * sender's reach now, beside the invite's own role as the redeem resolves it.
 */
function grantedExtraRoles(
  context: RankContext,
  invite: Pick<Invite, 'extra_role_ids'>,
  primary: Role | undefined,
): Role[] {
  return extraRolesIn(context, invite).filter(
    (role) => extraRoleRefusal(context, role, primary) === null,
  );
}

/** A just-made invite as the lists show it, with its other roles' names. */
function withExtraNames(invite: Invite, extras: readonly Role[]): ListedInvite {
  return { ...invite, extra_roles: extras.map((role) => role.name) };
}

/**
 * `invite` as a list shows it: its role's current name (#7613) and its other
 * roles' current names (#8315), leaving out one the redeem drops whoever
 * sent it (deleted, Everyone, a base role, the invite's own role, or one
 * carrying `*`). So the list never names a role joining won't give, and
 * "Send again", which sends these names back, never asks for one the create
 * refuses.
 */
function listedIn(context: RankContext, invite: Invite): ListedInvite {
  const primary = inviteRoleIn(context, invite) ?? everyoneRoleOf(context);
  return {
    ...withCurrentRoleName(context, invite),
    extra_roles: extraRolesIn(context, invite)
      .filter((role) => {
        if (role.permissions.includes(WILDCARD)) return false;
        const refusal = extraRoleRefusal(context, role, primary);
        return refusal === null || refusal.kind === 'reach';
      })
      .map((role) => role.name),
  };
}

/**
 * The role an invite card or email names for an invite granting `role`.
 * Joining with only the Everyone role (#4191) joins as nobody in particular,
 * so it, like no role at all, is named as none.
 */
function shownInviteRole(role: Role | null | undefined): string | null {
  return role && role.system_key !== SystemRoleKeys.EVERYONE ? role.name : null;
}

/**
 * The role an invite naming `roleName` is checked as when it is minted: the
 * role of that name, or the Everyone role when none carries it. Only a chapter
 * default can reach the fallback (`resolveInviteRole`), since a named role
 * must exist (`existingInviteRole`).
 */
function namedRole(context: RankContext, roleName: string): Role | undefined {
  return (
    context.roles.find((candidate) => candidate.name === roleName) ??
    everyoneRoleOf(context)
  );
}

/**
 * The role `invite` stands for (#7613): the role with its `role_id`, so a
 * rename since it was made changes nothing. An invite without an id is
 * matched by the name it was made under, as every invite was before: one made
 * before `role_id` existed whose name matched no role then, one an older API
 * made while the migration was ahead of it, and one whose role was deleted
 * (`on delete set null` clears the id). That last kind is still captured by a
 * role created later under its old name, as before #7613 (#7621). An id
 * that doesn't resolve in this read (a role deleted while it ran) is not
 * matched by name. Undefined when neither finds a role.
 */
function inviteRoleIn(
  context: RankContext,
  invite: Pick<Invite, 'role' | 'role_id'>,
): Role | undefined {
  if (invite.role_id) {
    return context.roles.find((candidate) => candidate.id === invite.role_id);
  }
  return context.roles.find((candidate) => candidate.name === invite.role);
}

/**
 * `invite` with `role` reading its role's current name, so a list shows the
 * name an officer renamed it to (#7613). Unchanged when its role is gone.
 */
function withCurrentRoleName(context: RankContext, invite: Invite): Invite {
  const role = inviteRoleIn(context, invite);
  return role && role.name !== invite.role
    ? { ...invite, role: role.name }
    : invite;
}

/**
 * The role an invite is judged as for who may see and revoke it: its own
 * role ({@link inviteRoleIn}), or the Everyone role when it has none or its
 * own carries `*` (an invite minted before #4071). The redeem refuses that
 * last kind (`InviteService.resolveRedeemRoles`), so any inviter may see and
 * revoke it as a dead link.
 */
function redeemedRole(
  context: RankContext,
  invite: Pick<Invite, 'role' | 'role_id'>,
): Role | undefined {
  const named = inviteRoleIn(context, invite);
  return named && !named.permissions.includes(WILDCARD)
    ? named
    : everyoneRoleOf(context);
}

/**
 * Whether the caller in `context` may see, copy and revoke an invite
 * (`InviteService.inviteVisibility`): a `*` holder any, anyone else one whose
 * redeem grants only roles they could invite someone into: its own role, and
 * each of its other roles the redeem would grant (#8315). Copying a link
 * hands out everything it gives, so an officer never gets a link carrying a
 * role above them. An other role the redeem drops whoever sent it (Everyone,
 * a base role, the invite's own role, one carrying `*`) hides nothing.
 */
function visibilityIn(context: RankContext): (invite: Invite) => boolean {
  if (context.reach.wildcard) return () => true;
  const visibleByRole = new Map<string, boolean>();
  return (invite) => {
    // Keyed as `inviteRoleIn` resolves: by id when the invite has one, then
    // by its other roles.
    const extras = [...(invite.extra_role_ids ?? [])].sort().join(',');
    const key = `${invite.role_id ? `id:${invite.role_id}` : `name:${invite.role}`}|${extras}`;
    let visible = visibleByRole.get(key);
    if (visible === undefined) {
      const primary = inviteRoleIn(context, invite) ?? everyoneRoleOf(context);
      visible =
        inviteRefusal(context, redeemedRole(context, invite)) === null &&
        extraRolesIn(context, invite).every((role) => {
          const refusal = extraRoleRefusal(context, role, primary);
          return (
            refusal === null ||
            refusal.kind === 'invalid' ||
            role.permissions.includes(WILDCARD)
          );
        });
      visibleByRole.set(key, visible);
    }
    return visible;
  };
}
