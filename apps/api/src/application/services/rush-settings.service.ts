import {
  BadRequestException,
  GoneException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  RUSH_BID_EXPIRY_DAYS_DEFAULT,
  RUSH_BID_EXPIRY_DAYS_MAX,
  RUSH_BID_EXPIRY_DAYS_MIN,
  RUSH_STALE_DAYS_DEFAULT,
  RUSH_STALE_DAYS_MAX,
  RUSH_STALE_DAYS_MIN,
  rushNewMembersTier,
  memberLabel,
} from '@repo/validation';
import { RUSH_PIPELINE_REPOSITORY } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import { CHAT_CHANNEL_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatChannelRepository } from '#domain/repositories/chat.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { PLEDGE_CLASS_REPOSITORY } from '#domain/repositories/pledge-class.repository.interface';
import type { IPledgeClassRepository } from '#domain/repositories/pledge-class.repository.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import type { PledgeClass } from '#domain/entities/pledge-class.entity';
import { SystemPermissions } from '#domain/constants/permissions';
import type {
  RushSettings,
  RushSettingsPatch,
  RushSettingsRow,
  RushSettingsSkippedMember,
} from '#domain/entities/rush-pipeline.entity';
import type { Role } from '#domain/entities/role.entity';
import { ChannelAccessService } from './channel-access.service';
import { RbacService } from './rbac.service';
import { InviteService } from './invite.service';

/** Whether a member's resolved permissions reach `rush:view`. */
function canViewRush(permissions: ReadonlySet<string>): boolean {
  return permissions.has('*') || permissions.has(SystemPermissions.RUSH_VIEW);
}

/**
 * The Recruitment settings page's own settings (#5934, #5973,
 * `spec/behavior/ifc-recruitment.md` § Where the chapter's settings live):
 * the stale days, the role an accepted PNM's invite carries, the recruitment
 * contacts role (a Group until #6293) and the card channel. Stages and tags are
 * `RushPipelineService`'s. Reading needs `rush:view`; saving `rush:manage`.
 */
@Injectable()
export class RushSettingsService {
  constructor(
    @Inject(RUSH_PIPELINE_REPOSITORY)
    private readonly pipelineRepo: IRushPipelineRepository,
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(ROLE_TIER_REPOSITORY)
    private readonly tierRepo: IRoleTierRepository,
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    @Inject(PLEDGE_CLASS_REPOSITORY)
    private readonly pledgeClassRepo: IPledgeClassRepository,
    private readonly channelAccess: ChannelAccessService,
    private readonly rbac: RbacService,
    private readonly inviteService: InviteService,
  ) {}

  /** The settings, defaults filled in; no row reads as the defaults. */
  async get(chapterId: string): Promise<RushSettings> {
    const row = await this.pipelineRepo.findSettings(chapterId);
    return this.view(chapterId, row);
  }

  /**
   * Saves the fields `patch` names. Each pick must be this chapter's: a
   * new-member role that doesn't hold everything (`*`), a contacts role that
   * doesn't either, and a channel everyone who
   * can read holds `rush:view`, because the card shows a prospect's name and
   * stage to the whole channel (`ifc-recruitment.md` § What a submission
   * does).
   */
  async save(
    chapterId: string,
    patch: RushSettingsPatch & {
      /** Retired (#6293): a phone build in a store may still send it. */
      contacts_group_id?: string | null;
    },
    actorId: string,
  ): Promise<RushSettings> {
    if (patch.contacts_group_id != null) {
      throw new GoneException(CONTACTS_GROUP_GONE);
    }
    const write: RushSettingsPatch & { card_channel_warned_at?: null } = {};
    if (patch.stale_days !== undefined) {
      const days = patch.stale_days;
      if (
        !Number.isInteger(days) ||
        days < RUSH_STALE_DAYS_MIN ||
        days > RUSH_STALE_DAYS_MAX
      ) {
        throw new BadRequestException(
          `Pick from ${RUSH_STALE_DAYS_MIN} to ${RUSH_STALE_DAYS_MAX} days`,
        );
      }
      write.stale_days = days;
    }
    if (patch.bid_expiry_days !== undefined) {
      const days = patch.bid_expiry_days;
      if (
        !Number.isInteger(days) ||
        days < RUSH_BID_EXPIRY_DAYS_MIN ||
        days > RUSH_BID_EXPIRY_DAYS_MAX
      ) {
        throw new BadRequestException(
          `Bids last from ${RUSH_BID_EXPIRY_DAYS_MIN} to ${RUSH_BID_EXPIRY_DAYS_MAX} days`,
        );
      }
      write.bid_expiry_days = days;
    }
    if (patch.new_member_role_id !== undefined) {
      if (patch.new_member_role_id !== null) {
        await this.requireNewMemberRole(
          chapterId,
          patch.new_member_role_id,
          actorId,
        );
      }
      write.new_member_role_id = patch.new_member_role_id;
    }
    if (patch.contacts_role_id !== undefined) {
      if (patch.contacts_role_id !== null) {
        const [role] = await this.roleRepo.findByIds(
          [patch.contacts_role_id],
          chapterId,
        );
        if (!role) throw new NotFoundException('Role not found');
        // Everyone holding `*` is told anyway, as a `rush:manage` holder.
        if (holdsEverything(role)) {
          throw new BadRequestException(
            'Pick a role other than the President’s: they’re told already.',
          );
        }
      }
      write.contacts_role_id = patch.contacts_role_id;
    }
    if (patch.card_channel_id !== undefined) {
      if (patch.card_channel_id !== null) {
        await this.requirePrivateEnoughChannel(
          chapterId,
          patch.card_channel_id,
          actorId,
        );
      }
      write.card_channel_id = patch.card_channel_id;
      // A new pick passed the check just now: a later failure is told again.
      write.card_channel_warned_at = null;
    }
    if (patch.new_member_class_id !== undefined) {
      if (patch.new_member_class_id !== null) {
        const found = await this.pledgeClassRepo.findById(
          patch.new_member_class_id,
          chapterId,
        );
        if (!found) throw new NotFoundException('Class not found');
      }
      write.new_member_class_id = patch.new_member_class_id;
    }
    if (patch.bid_night_screen !== undefined) {
      write.bid_night_screen = patch.bid_night_screen;
    }
    if (Object.keys(write).length === 0) return this.get(chapterId);
    const row = await this.pipelineRepo.saveSettings(chapterId, write);
    return this.view(chapterId, row);
  }

  /**
   * The role an accepted PNM's invite carries: the one picked, while it is
   * still the chapter's, else the default. Null when there is neither, and
   * the settings page then asks the chapter to pick one.
   */
  async newMemberRoleId(chapterId: string): Promise<string | null> {
    const row = await this.pipelineRepo.findSettings(chapterId);
    return (
      row?.new_member_role_id ?? (await this.defaultNewMemberRoleId(chapterId))
    );
  }

  /**
   * The class a bid is extended into (#6561): the one picked, else the
   * chapter's newest (the end of its list), else none.
   */
  async bidClass(chapterId: string): Promise<PledgeClass | null> {
    const [row, classes] = await Promise.all([
      this.pipelineRepo.findSettings(chapterId),
      this.pledgeClassRepo.findByChapter(chapterId),
    ]);
    const picked = row?.new_member_class_id ?? null;
    if (picked) {
      const found = classes.find((klass) => klass.id === picked);
      if (found) return found;
    }
    return classes.reduce<PledgeClass | null>(
      (newest, klass) =>
        newest === null || klass.position >= newest.position ? klass : newest,
      null,
    );
  }

  /** Whether the bid-night screen is on (#6561); on with no row. */
  async bidNightScreen(chapterId: string): Promise<boolean> {
    const row = await this.pipelineRepo.findSettings(chapterId);
    return row?.bid_night_screen ?? true;
  }

  /**
   * The card channel, when it is still one only recruitment reads (#6561):
   * the rule {@link save} checks when it is picked, checked again at every
   * post, since roles and lists change after. Null when there is none or it
   * no longer passes, and nothing is posted. With it, who reads it, so the
   * caller posts as one of them.
   */
  async postableCardChannel(
    chapterId: string,
  ): Promise<{ channel: ChatChannel; readerIds: string[] } | null> {
    const check = await this.cardChannelCheck(chapterId);
    return check.status === 'postable' ? check : null;
  }

  /**
   * {@link postableCardChannel}, telling apart why nothing is posted (#5985):
   * `none` when no channel is picked or it is gone (archived, deleted), and
   * `not_private` when it is there but someone who reads it can't open
   * recruitment, which `rush:manage` holders are told about once.
   */
  async cardChannelCheck(
    chapterId: string,
  ): Promise<
    | { status: 'none' }
    | { status: 'not_private'; channel: ChatChannel }
    | { status: 'postable'; channel: ChatChannel; readerIds: string[] }
  > {
    const row = await this.pipelineRepo.findSettings(chapterId);
    const channelId = row?.card_channel_id ?? null;
    if (!channelId) return { status: 'none' };
    const read = await this.cardChannelReaders(chapterId, channelId);
    if (!read) return { status: 'none' };
    if (read.outside > 0)
      return { status: 'not_private', channel: read.channel };
    return {
      status: 'postable',
      channel: read.channel,
      readerIds: read.readers.map((r) => r.user_id),
    };
  }

  /**
   * True the first time it is asked for this channel since it was picked:
   * the "no longer private enough" notice goes once (#5985).
   */
  claimCardChannelWarning(
    chapterId: string,
    channelId: string,
  ): Promise<boolean> {
    return this.pipelineRepo.claimCardChannelWarning(chapterId, channelId);
  }

  /** Undoes {@link claimCardChannelWarning} when the notice didn't go out. */
  releaseCardChannelWarning(
    chapterId: string,
    channelId: string,
  ): Promise<void> {
    return this.pipelineRepo.releaseCardChannelWarning(chapterId, channelId);
  }

  /**
   * The one privacy rule for the card channel, shared by the pick
   * ({@link requirePrivateEnoughChannel}) and every post
   * ({@link postableCardChannel}): a live, non-DM channel of the chapter,
   * who reads it, and how many of them can't open recruitment (`rush:view`).
   * Null when there is no such channel.
   */
  private async cardChannelReaders(
    chapterId: string,
    channelId: string,
  ): Promise<{
    channel: ChatChannel;
    readers: Awaited<ReturnType<ChannelAccessService['channelReaders']>>;
    outside: number;
  } | null> {
    const channel = await this.channelRepo.findById(channelId, chapterId);
    if (
      !channel ||
      channel.archived_at !== null ||
      channel.type === 'DM' ||
      channel.type === 'GROUP_DM'
    ) {
      return null;
    }
    const readers = await this.channelAccess.channelReaders(channel, chapterId);
    const outside = readers.filter(
      (reader) => !canViewRush(reader.permissions),
    ).length;
    return { channel, readers, outside };
  }

  /** How long a bid stays open, from the settings row alone. */
  async bidExpiryDays(chapterId: string): Promise<number> {
    const row = await this.pipelineRepo.findSettings(chapterId);
    return row?.bid_expiry_days ?? RUSH_BID_EXPIRY_DAYS_DEFAULT;
  }

  private async view(
    chapterId: string,
    row: RushSettingsRow | null,
  ): Promise<RushSettings> {
    const roleId = row?.contacts_role_id ?? null;
    const [defaultRoleId, skipped] = await Promise.all([
      this.defaultNewMemberRoleId(chapterId),
      roleId === null
        ? Promise.resolve([])
        : this.roleHoldersWithoutView(chapterId, roleId),
    ]);
    return {
      stale_days: row?.stale_days ?? RUSH_STALE_DAYS_DEFAULT,
      bid_expiry_days: row?.bid_expiry_days ?? RUSH_BID_EXPIRY_DAYS_DEFAULT,
      new_member_role_id: row?.new_member_role_id ?? null,
      default_new_member_role_id: defaultRoleId,
      contacts_group_id: null,
      contacts_group_skipped: [],
      contacts_role_id: roleId,
      contacts_role_skipped: skipped,
      card_channel_id: row?.card_channel_id ?? null,
      new_member_class_id: row?.new_member_class_id ?? null,
      bid_night_screen: row?.bid_night_screen ?? true,
    };
  }

  /**
   * The first role in the chapter's New members tier (`rushNewMembersTier`
   * finds the tier by name), by the roles' order in it. Null when the tier
   * was renamed away or holds no role.
   */
  private async defaultNewMemberRoleId(
    chapterId: string,
  ): Promise<string | null> {
    const [tiers, roles] = await Promise.all([
      this.tierRepo.findByChapter(chapterId),
      this.roleRepo.findByChapter(chapterId),
    ]);
    const tier = rushNewMembersTier(tiers);
    if (!tier) return null;
    const first = roles
      .filter((role) => role.tier_id === tier.id && !holdsEverything(role))
      .sort(
        (a, b) =>
          a.display_order - b.display_order || a.name.localeCompare(b.name),
      )[0];
    return first?.id ?? null;
  }

  /**
   * The role is the chapter's, doesn't hold everything, and is one the person
   * picking it could invite someone into themself (the invite rank rules,
   * #4546), so an officer can't set a role above their own reach. The
   * seat an accepted bid saves is made as from someone who may invite into
   * it (`InviteService.createSeatForAcceptedProspect`), which the redeem
   * checks again; it emails no one.
   */
  private async requireNewMemberRole(
    chapterId: string,
    roleId: string,
    actorId: string,
  ): Promise<void> {
    const [role] = await this.roleRepo.findByIds([roleId], chapterId);
    if (!role) throw new NotFoundException('Role not found');
    if (holdsEverything(role)) {
      throw new BadRequestException(
        "A new member can't join with a role that can do everything",
      );
    }
    const invitable = await this.inviteService.findInvitableRoleIds(
      chapterId,
      actorId,
    );
    if (!invitable.includes(role.id)) {
      throw new ForbiddenException(
        `Your role can't invite someone in as ${role.name}`,
      );
    }
  }

  /**
   * The card shows to everyone who can read the channel, so each of them
   * must hold `rush:view`. Checked when the channel is picked; the
   * interest-form slice checks again at every post.
   */
  private async requirePrivateEnoughChannel(
    chapterId: string,
    channelId: string,
    actorId: string,
  ): Promise<void> {
    const read = await this.cardChannelReaders(chapterId, channelId);
    // A channel the picker can't read answers as one that isn't there, so a
    // save can't learn another channel's name or who reads it.
    if (!read || !read.readers.some((reader) => reader.user_id === actorId)) {
      throw new NotFoundException('Channel not found');
    }
    const { channel, outside } = read;
    if (outside > 0) {
      throw new BadRequestException(
        `${outside} ${outside === 1 ? 'person' : 'people'} who can read #${channel.name} can't open recruitment. Pick a channel only recruitment can see.`,
      );
    }
  }

  /**
   * Members holding the contacts role who lack `rush:view`, by name, so the
   * page can say.
   */
  private async roleHoldersWithoutView(
    chapterId: string,
    roleId: string,
  ): Promise<RushSettingsSkippedMember[]> {
    const access = await this.rbac.getChapterMemberAccess(chapterId);
    const skipped = access
      .filter(
        (member) =>
          member.role_ids.includes(roleId) && !canViewRush(member.permissions),
      )
      .map((member) => member.user_id);
    if (skipped.length === 0) return [];
    const users = await this.userRepo.findByIds(skipped);
    const names = new Map(users.map((user) => [user.id, user.display_name]));
    return skipped
      .map((id) => ({
        user_id: id,
        display_name: memberLabel(names.get(id), id),
      }))
      .sort((a, b) => a.display_name.localeCompare(b.display_name));
  }
}

function holdsEverything(role: Pick<Role, 'permissions'>): boolean {
  return role.permissions.includes('*');
}

/** What an older app hears when it picks a Group for recruitment contacts. */
const CONTACTS_GROUP_GONE =
  'Groups are gone. Pick a role for recruitment contacts instead, and update the app.';
