import { RushSettingsService } from './rush-settings.service';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IRushBidVoteRepository } from '#domain/repositories/rush-bid-vote.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import type { IChatChannelRepository } from '#domain/repositories/chat.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { RushSettingsRow } from '#domain/entities/rush-pipeline.entity';
import type { ChannelAccessService } from './channel-access.service';
import type { RbacService } from './rbac.service';
import type { InviteService } from './invite.service';
import {
  GoneError,
  InvalidInputError,
  NotFoundError,
} from '#domain/errors/domain-error';

const CHAPTER = 'ch-1';
const ACTOR = 'officer-1';

const role = (
  id: string,
  tier_id: string | null,
  display_order: number,
  permissions: string[] = ['members:view'],
) => ({
  id,
  chapter_id: CHAPTER,
  name: id,
  tier_id,
  display_order,
  permissions,
});

/**
 * The Recruitment settings page's own settings (#5934, #5973): the stale
 * days, the new-member role and its default, the contacts Group and who in it
 * is skipped, and the card channel's privacy check.
 */
describe('RushSettingsService', () => {
  let row: RushSettingsRow | null;
  let pipelineRepo: { findSettings: jest.Mock; saveSettings: jest.Mock };
  let bidVoteRepo: { listMemberIds: jest.Mock };
  let roleRepo: {
    findByChapter: jest.Mock;
    findByIds: jest.Mock;
    findByChapterAndSystemKey: jest.Mock;
  };
  let tierRepo: { findByChapter: jest.Mock };
  let channelRepo: { findById: jest.Mock };
  let userRepo: { findByIds: jest.Mock };
  let channelAccess: { channelReaders: jest.Mock };
  let rbac: { getChapterMemberAccess: jest.Mock };
  let inviteService: { findInvitableRoleIds: jest.Mock };
  let service: RushSettingsService;

  const roles = [
    role('president', 'tier-exec', 0, ['*']),
    role('pledge-b', 'tier-new', 2),
    role('pledge-a', 'tier-new', 1),
    role('brother', 'tier-members', 0),
  ];

  beforeEach(() => {
    row = null;
    pipelineRepo = {
      findSettings: jest.fn(() => Promise.resolve(row)),
      saveSettings: jest.fn((chapter_id: string, patch: object) => {
        row = {
          chapter_id,
          stale_days: 7,
          bid_expiry_days: 7,
          new_member_role_id: null,
          contacts_role_id: null,
          card_channel_id: null,
          card_channel_warned_at: null,
          new_member_class_id: null,
          bid_night_screen: true,
          vote_role_ids: null,
          vote_quorum_percent: 50,
          vote_pass_percent: 67,
          vote_can_abstain: true,
          vote_names_seen_by: 'nobody',
          ...row,
          ...(patch as Partial<RushSettingsRow>),
          updated_at: 'now',
        };
        return Promise.resolve(row);
      }),
    };
    bidVoteRepo = {
      listMemberIds: jest.fn().mockResolvedValue(['u-view', 'u-none']),
    };
    roleRepo = {
      findByChapterAndSystemKey: jest.fn((_chapter: string, key: string) =>
        Promise.resolve(key === 'MEMBER' ? roles[3] : null),
      ),
      findByChapter: jest.fn().mockResolvedValue(roles),
      findByIds: jest.fn((ids: string[]) =>
        Promise.resolve(roles.filter((r) => ids.includes(r.id))),
      ),
    };
    tierRepo = {
      findByChapter: jest.fn().mockResolvedValue([
        { id: 'tier-exec', name: 'Exec board', position: 1 },
        { id: 'tier-new', name: '  new   MEMBERS ', position: 4 },
      ]),
    };
    channelRepo = {
      findById: jest.fn((id: string) =>
        Promise.resolve(
          id === 'missing'
            ? null
            : ({
                id,
                name: id,
                type: id === 'dm' ? 'DM' : 'PUBLIC',
                archived_at: null,
              } as never),
        ),
      ),
    };
    userRepo = {
      findByIds: jest.fn((ids: string[]) =>
        Promise.resolve(
          ids.map((id) => ({ id, display_name: `Name ${id}` }) as never),
        ),
      ),
    };
    channelAccess = {
      channelReaders: jest.fn((channel: { id: string }) =>
        Promise.resolve(
          channel.id === 'open'
            ? [
                { user_id: ACTOR, permissions: new Set(['rush:view']) },
                { user_id: 'b', permissions: new Set(['members:view']) },
              ]
            : channel.id === 'hidden'
              ? [{ user_id: 'p', permissions: new Set(['*']) }]
              : [
                  { user_id: ACTOR, permissions: new Set(['rush:view']) },
                  { user_id: 'p', permissions: new Set(['*']) },
                ],
        ),
      ),
    };
    rbac = {
      getChapterMemberAccess: jest.fn().mockResolvedValue([
        {
          user_id: 'u-view',
          role_ids: ['brother'],
          permissions: new Set(['rush:view']),
        },
        {
          user_id: 'u-none',
          role_ids: ['brother'],
          permissions: new Set(['members:view']),
        },
        {
          user_id: 'u-other',
          role_ids: ['pledge-a'],
          permissions: new Set(['members:view']),
        },
      ]),
    };
    inviteService = {
      findInvitableRoleIds: jest
        .fn()
        .mockResolvedValue(['nm', 'pledge-a', 'brother']),
    };
    service = new RushSettingsService(
      pipelineRepo as unknown as IRushPipelineRepository,
      bidVoteRepo as unknown as IRushBidVoteRepository,
      roleRepo as unknown as IRoleRepository,
      tierRepo as unknown as IRoleTierRepository,
      channelRepo as unknown as IChatChannelRepository,
      userRepo as unknown as IUserRepository,
      channelAccess as unknown as ChannelAccessService,
      rbac as unknown as RbacService,
      inviteService as unknown as InviteService,
    );
  });

  it('reads the defaults with no row: 7 days, the first New members role', async () => {
    await expect(service.get(CHAPTER)).resolves.toEqual({
      stale_days: 7,
      bid_expiry_days: 7,
      new_member_role_id: null,
      default_new_member_role_id: 'pledge-a',
      contacts_group_id: null,
      contacts_group_skipped: [],
      contacts_role_id: null,
      contacts_role_skipped: [],
      card_channel_id: null,
      vote_role_ids: ['brother'],
      vote_quorum_percent: 50,
      vote_pass_percent: 67,
      vote_can_abstain: true,
      vote_names_seen_by: 'nobody',
      vote_member_count: 2,
    });
  });

  it('has no default role when the New members tier was renamed away', async () => {
    tierRepo.findByChapter.mockResolvedValue([
      { id: 'tier-new', name: 'Pledges', position: 4 } as never,
    ]);
    await expect(service.get(CHAPTER)).resolves.toMatchObject({
      default_new_member_role_id: null,
    });
  });

  it('saves only the fields it is sent and keeps the rest', async () => {
    await service.save(CHAPTER, { stale_days: 10 }, ACTOR);
    const saved = await service.save(
      CHAPTER,
      {
        new_member_role_id: 'brother',
      },
      ACTOR,
    );
    expect(saved).toMatchObject({
      stale_days: 10,
      new_member_role_id: 'brother',
    });
    expect(pipelineRepo.saveSettings).toHaveBeenLastCalledWith(CHAPTER, {
      new_member_role_id: 'brother',
    });
  });

  it('refuses stale days out of range', async () => {
    await expect(
      service.save(CHAPTER, { stale_days: 0 }, ACTOR),
    ).rejects.toThrow(InvalidInputError);
    await expect(
      service.save(CHAPTER, { stale_days: 61 }, ACTOR),
    ).rejects.toThrow(InvalidInputError);
  });

  it('refuses a role the person picking it could not invite someone into', async () => {
    inviteService.findInvitableRoleIds.mockResolvedValue(['pledge-a']);
    await expect(
      service.save(CHAPTER, { new_member_role_id: 'brother' }, ACTOR),
    ).rejects.toThrow("Your role can't invite someone in as brother");
    expect(inviteService.findInvitableRoleIds).toHaveBeenCalledWith(
      CHAPTER,
      ACTOR,
    );
  });

  it('takes the retired bid days from an older app, and changes nothing', async () => {
    await expect(
      service.save(CHAPTER, { bid_expiry_days: 3 }, ACTOR),
    ).resolves.toMatchObject({ bid_expiry_days: 7 });
    expect(pipelineRepo.saveSettings).not.toHaveBeenCalled();
    await service.save(CHAPTER, { bid_expiry_days: 3, stale_days: 9 }, ACTOR);
    expect(pipelineRepo.saveSettings).toHaveBeenCalledWith(CHAPTER, {
      stale_days: 9,
    });
  });

  it("refuses another chapter's role and a role that can do everything", async () => {
    await expect(
      service.save(CHAPTER, { new_member_role_id: 'elsewhere' }, ACTOR),
    ).rejects.toThrow(NotFoundError);
    await expect(
      service.save(CHAPTER, { new_member_role_id: 'president' }, ACTOR),
    ).rejects.toThrow(InvalidInputError);
    expect(pipelineRepo.saveSettings).not.toHaveBeenCalled();
  });

  it('names the contacts role holders who are skipped for lacking rush:view (#6293)', async () => {
    const saved = await service.save(
      CHAPTER,
      { contacts_role_id: 'brother' },
      ACTOR,
    );
    expect(saved.contacts_role_id).toBe('brother');
    expect(saved.contacts_role_skipped).toEqual([
      { user_id: 'u-none', display_name: 'Name u-none' },
    ]);
    // The retired Group fields read as nothing, for builds in stores.
    expect(saved.contacts_group_id).toBeNull();
    expect(saved.contacts_group_skipped).toEqual([]);
  });

  it("refuses another chapter's role, or the President's, for the contacts", async () => {
    await expect(
      service.save(CHAPTER, { contacts_role_id: 'elsewhere' }, ACTOR),
    ).rejects.toThrow(NotFoundError);
    await expect(
      service.save(CHAPTER, { contacts_role_id: 'president' }, ACTOR),
    ).rejects.toThrow(InvalidInputError);
    expect(pipelineRepo.saveSettings).not.toHaveBeenCalled();
  });

  it('answers a Group pick from an older app 410 Gone, and lets its null through as nothing', async () => {
    await expect(
      service.save(CHAPTER, { contacts_group_id: 'group-1' }, ACTOR),
    ).rejects.toThrow(GoneError);
    await expect(
      service.save(CHAPTER, { contacts_group_id: null }, ACTOR),
    ).resolves.toMatchObject({ contacts_group_id: null });
    expect(pipelineRepo.saveSettings).not.toHaveBeenCalled();
  });

  it('takes a card channel only when everyone who can read it holds rush:view', async () => {
    await expect(
      service.save(CHAPTER, { card_channel_id: 'recruitment' }, ACTOR),
    ).resolves.toMatchObject({ card_channel_id: 'recruitment' });
    await expect(
      service.save(CHAPTER, { card_channel_id: 'open' }, ACTOR),
    ).rejects.toThrow("1 person who can read #open can't open recruitment");
    for (const id of ['dm', 'missing']) {
      await expect(
        service.save(CHAPTER, { card_channel_id: id }, ACTOR),
      ).rejects.toThrow(NotFoundError);
    }
  });

  it("answers a channel the picker can't read as missing, naming nothing", async () => {
    const refusal = await service
      .save(CHAPTER, { card_channel_id: 'hidden' }, ACTOR)
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(NotFoundError);
    expect((refusal as Error).message).toBe('Channel not found');
  });

  it('clears a pick with null', async () => {
    await service.save(CHAPTER, { card_channel_id: 'recruitment' }, ACTOR);
    await expect(
      service.save(CHAPTER, { card_channel_id: null }, ACTOR),
    ).resolves.toMatchObject({ card_channel_id: null });
  });

  // `spec/behavior/rush.md` § Voting on bids.
  describe('the rules for a vote on bids (#7674)', () => {
    it('saves the rules it is sent, with who votes now', async () => {
      bidVoteRepo.listMemberIds.mockResolvedValue(['u-other']);
      await expect(
        service.save(
          CHAPTER,
          {
            vote_role_ids: ['pledge-a', 'president'],
            vote_quorum_percent: 60,
            vote_pass_percent: 75,
            vote_can_abstain: false,
            vote_names_seen_by: 'runner',
          },
          ACTOR,
        ),
      ).resolves.toMatchObject({
        vote_role_ids: ['pledge-a', 'president'],
        vote_quorum_percent: 60,
        vote_pass_percent: 75,
        vote_can_abstain: false,
        vote_names_seen_by: 'runner',
        vote_member_count: 1,
      });
      expect(pipelineRepo.saveSettings).toHaveBeenCalledWith(CHAPTER, {
        vote_role_ids: ['pledge-a', 'president'],
        vote_quorum_percent: 60,
        vote_pass_percent: 75,
        vote_can_abstain: false,
        vote_names_seen_by: 'runner',
      });
      // Turning abstaining off is a value, not a field left out.
      await service.save(CHAPTER, { vote_can_abstain: true }, ACTOR);
      expect(pipelineRepo.saveSettings).toHaveBeenLastCalledWith(CHAPTER, {
        vote_can_abstain: true,
      });
    });

    it("refuses another chapter's role, and saves nothing", async () => {
      await expect(
        service.save(
          CHAPTER,
          { vote_role_ids: ['pledge-a', 'elsewhere'] },
          ACTOR,
        ),
      ).rejects.toThrow(new NotFoundError('Role not found'));
      expect(roleRepo.findByIds).toHaveBeenCalledWith(
        ['pledge-a', 'elsewhere'],
        CHAPTER,
      );
      expect(pipelineRepo.saveSettings).not.toHaveBeenCalled();
    });

    it('reads as nobody when nothing is picked and the Actives role is gone', async () => {
      roleRepo.findByChapterAndSystemKey.mockResolvedValue(null);
      bidVoteRepo.listMemberIds.mockResolvedValue([]);
      await expect(service.get(CHAPTER)).resolves.toMatchObject({
        vote_role_ids: [],
        vote_member_count: 0,
      });
    });
  });

  // The rule a pick passes, checked again at every post.
  describe('cardChannelCheck', () => {
    it('tells a channel that opened up apart from none (#5985)', async () => {
      await expect(service.cardChannelCheck(CHAPTER)).resolves.toEqual({
        status: 'none',
      });
      await service.save(CHAPTER, { card_channel_id: 'recruitment' }, ACTOR);
      await expect(service.cardChannelCheck(CHAPTER)).resolves.toMatchObject({
        status: 'postable',
        channel: { id: 'recruitment' },
        readerIds: [ACTOR, 'p'],
      });
      row = { ...row!, card_channel_id: 'open' };
      await expect(service.cardChannelCheck(CHAPTER)).resolves.toMatchObject({
        status: 'not_private',
        channel: { id: 'open' },
      });
      // A channel since deleted is no channel, not a privacy failure.
      row = { ...row, card_channel_id: 'missing' };
      await expect(service.cardChannelCheck(CHAPTER)).resolves.toEqual({
        status: 'none',
      });
    });

    it('clears the once-only warning when the channel is picked again (#5985)', async () => {
      await service.save(CHAPTER, { card_channel_id: 'recruitment' }, ACTOR);
      expect(pipelineRepo.saveSettings).toHaveBeenLastCalledWith(CHAPTER, {
        card_channel_id: 'recruitment',
        card_channel_warned_at: null,
      });
      await service.save(CHAPTER, { stale_days: 5 }, ACTOR);
      expect(pipelineRepo.saveSettings).toHaveBeenLastCalledWith(CHAPTER, {
        stale_days: 5,
      });
    });
  });
});
