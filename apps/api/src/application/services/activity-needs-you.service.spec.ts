import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import type {
  ActivityCardReads,
  ChatChannelView,
  ChatMessage,
} from '#domain/entities/chat.entity';
import type { Chapter } from '#domain/entities/chapter.entity';
import { chapterFixture } from '#test/helpers/entity-fixtures';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IActivityItemReadRepository } from '#domain/repositories/activity-item-read.repository.interface';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import type { ICouncilOfficerRepository } from '#domain/repositories/council-officer.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { ChatBlockService } from './chat-block.service';
import type { ChatReminderService } from './chat-reminder.service';
import type { ChatChannelListService } from './chat-channel-list.service';
import type { RbacService } from './rbac.service';
import type { RushBidVoteService } from './rush-bid-vote.service';
import {
  ActivityNeedsYouService,
  NEEDS_YOU_ASK_LIMIT,
} from './activity-needs-you.service';

const ME = 'me';
const NOW = new Date('2026-12-21T18:00:00.000Z');
const hoursFromNow = (hours: number) =>
  new Date(NOW.getTime() + hours * 60 * 60 * 1000).toISOString();

const message = (
  id: string,
  kind: ChatMessage['kind'],
  payload: Record<string, unknown>,
  over: Partial<ChatMessage> = {},
) =>
  ({
    id,
    channel_id: 'social',
    sender_id: 'someone',
    kind,
    payload,
    thread_root_id: null,
    created_at: hoursFromNow(-2),
    ...over,
  }) as ChatMessage;

const poll = (
  id: string,
  closesAt: string | null,
  over: Partial<ChatMessage> = {},
) =>
  message(
    id,
    'poll',
    {
      question: `Question ${id}`,
      options: [
        { id: 'a', label: 'Yes' },
        { id: 'b', label: 'No' },
      ],
      closes_at: closesAt,
    },
    over,
  );

const signup = (id: string, closesAt: string | null) =>
  message(id, 'signup', {
    title: `Sheet ${id}`,
    slots: [{ id: 's1', label: 'Setup', capacity: 4 }],
    closes_at: closesAt,
  });

const NO_CARDS: ActivityCardReads = {
  polls: [],
  own_polls: [],
  signups: [],
  forms: [],
  votes: [],
  signup_claims: [],
  form_answers: [],
};

function setup(
  cards: Partial<ActivityCardReads>,
  member: Partial<
    Awaited<ReturnType<IActivityItemReadRepository['readMember']>>
  > = {},
) {
  const readActivityCards = jest
    .fn()
    .mockResolvedValue({ ...NO_CARDS, ...cards });
  const readMember = jest.fn().mockResolvedValue({
    reminders: [],
    snoozes: [],
    unread_since: null,
    ...member,
  });
  const listFor = jest.fn().mockResolvedValue([{ id: 'reminder-1' }]);
  const findLiveLinksForChapter = jest.fn().mockResolvedValue([]);
  const findListings = jest.fn().mockResolvedValue([]);
  const getEffectivePermissions = jest.fn().mockResolvedValue([]);
  const waitingOn = jest.fn().mockResolvedValue(null);
  const findById = jest.fn().mockResolvedValue(null);
  const jobRoles = jest.fn().mockResolvedValue([]);
  const service = new ActivityNeedsYouService(
    {
      getChannels: jest
        .fn()
        .mockResolvedValue([
          { id: 'social', name: 'social', type: 'PUBLIC' } as ChatChannelView,
        ]),
    } as unknown as ChatChannelListService,
    {
      listBlockedUserIds: jest.fn().mockResolvedValue(['blocked']),
    } as unknown as ChatBlockService,
    { readActivityCards } as unknown as IChatMessageRepository,
    { readMember } as unknown as IActivityItemReadRepository,
    { listFor } as unknown as ChatReminderService,
    {
      findLiveLinksForChapter,
      findListings,
    } as unknown as IAffiliationRepository,
    { getEffectivePermissions } as unknown as RbacService,
    { waitingOn } as unknown as RushBidVoteService,
    { findById } as unknown as IChapterRepository,
    { jobRoles } as unknown as ICouncilOfficerRepository,
  );
  return {
    service,
    readActivityCards,
    readMember,
    listFor,
    findLiveLinksForChapter,
    findListings,
    getEffectivePermissions,
    waitingOn,
    findById,
    jobRoles,
  };
}

const idsOf = async (built: ReturnType<typeof setup>) =>
  (await built.service.getNeedsYou('chapter', ME, null, NOW)).asks.map(
    (ask) => ask.message_id,
  );

describe('ActivityNeedsYouService', () => {
  describe("the chapter's plan (#8877)", () => {
    const planOf = async (
      over: Partial<Chapter>,
      permissions = ['billing:view'],
    ) => {
      const built = setup({});
      built.findById.mockResolvedValue(
        chapterFixture({
          subscription_status: 'past_due',
          past_due_since: NOW.toISOString(),
          ...over,
        }),
      );
      built.getEffectivePermissions.mockResolvedValue(permissions);
      const view = await built.service.getNeedsYou('chapter', ME, null, NOW);
      return { ...built, billing: view.billing };
    };

    it('stands for an officer who sees billing, and for no member', async () => {
      expect((await planOf({})).billing).toMatchObject({ kind: 'card_failed' });
      expect((await planOf({}, ['members:view'])).billing).toBeNull();
    });

    it('leaves out a charge that is only on its way', async () => {
      const { billing } = await planOf({
        subscription_status: 'active',
        past_due_since: null,
        subscription_id: 'sub_1',
        billing_start: 'founding',
        first_charge_pending: true,
        card_on_file: true,
        current_period_end: new Date(
          NOW.getTime() + 3 * 24 * 60 * 60_000,
        ).toISOString(),
      });
      expect(billing).toBeNull();
    });

    it('never costs the rest of the list', async () => {
      const built = setup({ polls: [poll('p1', null)] });
      built.findById.mockRejectedValue(new Error('database down'));
      const view = await built.service.getNeedsYou('chapter', ME, null, NOW);
      expect(view.billing).toBeNull();
      expect(view.asks).toHaveLength(1);
    });
  });

  describe("a council's invite (#8875)", () => {
    const link = (over: Record<string, unknown> = {}) => ({
      id: 'cl-1',
      council_id: 'ifc',
      status: 'proposed',
      proposed_by_side: 'council',
      created_at: hoursFromNow(-5),
      ...over,
    });
    const council = (over: Record<string, unknown> = {}) => ({
      id: 'ifc',
      name: 'Interfraternity Council',
      council_verified_at: hoursFromNow(-48),
      recruitment_model: 'open_bidding',
      ...over,
    });
    const invite = {
      link_id: 'cl-1',
      council_name: 'Interfraternity Council',
      recruits: true,
      created_at: hoursFromNow(-5),
    };
    const invitesOf = async (
      links: object[],
      councils: object[],
      permissions = ['chapter-config:manage'],
    ) => {
      const built = setup({});
      built.findLiveLinksForChapter.mockResolvedValue(links);
      built.findListings.mockResolvedValue(councils);
      built.getEffectivePermissions.mockResolvedValue(permissions);
      const view = await built.service.getNeedsYou('chapter', ME, null, NOW);
      return { ...built, invites: view.council_invites };
    };

    it.each([
      ['an officer who can answer it', ['chapter-config:manage'], [invite]],
      ['the president', ['*'], [invite]],
      ['a member', ['members:view'], []],
    ])('shows it to %s', async (_who, permissions, shown) => {
      const read = await invitesOf([link()], [council()], permissions);

      expect(read.invites).toEqual(shown);
      expect(read.findLiveLinksForChapter).toHaveBeenCalledWith('chapter');
      expect(read.getEffectivePermissions).toHaveBeenCalledWith('chapter', ME);
    });

    it('says when the council runs no recruitment', async () => {
      const { invites } = await invitesOf(
        [link()],
        [council({ recruitment_model: 'none' })],
      );

      expect(invites).toEqual([{ ...invite, recruits: false }]);
    });

    it('says a chapter with no interest form shares no sign-ups', async () => {
      const { invites } = await invitesOf(
        [link()],
        [council(), { id: 'chapter', org_archetype: 'nphc' }],
      );

      expect(invites).toEqual([{ ...invite, recruits: false }]);
    });

    it('holds the invite of a council pending approval', async () => {
      const read = await invitesOf(
        [link()],
        [council({ council_verified_at: null })],
      );

      expect(read.invites).toEqual([]);
    });

    it("leaves out the chapter's own ask and a council that suspended it, and reads nothing more", async () => {
      const read = await invitesOf(
        [
          link({ proposed_by_side: 'chapter' }),
          link({ id: 'cl-2', status: 'suspended' }),
        ],
        [council()],
      );

      expect(read.invites).toEqual([]);
      expect(read.findListings).not.toHaveBeenCalled();
      expect(read.getEffectivePermissions).not.toHaveBeenCalled();
    });
  });

  describe("the council's jobs (#8921)", () => {
    const joined = { council_id: 'ifc', status: 'accepted' };
    const council = (council_verified_at: string | null) => ({
      id: 'ifc',
      name: 'Interfraternity Council',
      council_verified_at,
    });
    const jobsOf = async ({
      states = ['open', 'own', 'open', 'none', 'matched'],
      permissions = ['chapter-config:manage', 'chapter-config:view'],
      verified = hoursFromNow(-48) as string | null,
      fails = false,
    }) => {
      const built = setup({});
      built.findLiveLinksForChapter.mockResolvedValue([joined]);
      built.findListings.mockResolvedValue([council(verified)]);
      built.getEffectivePermissions.mockResolvedValue(permissions);
      if (fails) built.jobRoles.mockRejectedValue(new Error('down'));
      else built.jobRoles.mockResolvedValue(states.map((state) => ({ state })));
      const view = await built.service.getNeedsYou('chapter', ME, null, NOW);
      return { ...built, jobs: view.council_jobs };
    };

    it('counts the ones nobody has answered', async () => {
      const { jobs } = await jobsOf({});
      expect(jobs).toEqual({
        council_name: 'Interfraternity Council',
        left: 2,
      });
    });

    it.each([
      ['every one is answered', { states: ['own', 'none', 'matched'] }],
      ['the reader is a member', { permissions: ['members:view'] }],
      ["they can't open the page", { permissions: ['chapter-config:manage'] }],
      ["the council isn't approved", { verified: null }],
      ['they could not be read', { fails: true }],
    ])('asks nothing when %s', async (_when, input) => {
      expect((await jobsOf(input)).jobs).toBeNull();
    });
  });

  it('orders every kind together, soonest to close first and no closing time last', async () => {
    expect(
      await idsOf(
        setup({
          polls: [
            poll('open-ended', null),
            poll('friday', hoursFromNow(72)),
            poll('tonight', hoursFromNow(3)),
          ],
          signups: [signup('tomorrow', hoursFromNow(20))],
        }),
      ),
    ).toEqual(['tonight', 'tomorrow', 'friday', 'open-ended']);
  });

  it('serves the row a client draws, with the thread a reply sits in', async () => {
    const { service } = setup({
      polls: [poll('p', hoursFromNow(3), { thread_root_id: 'root' })],
    });
    expect(
      (await service.getNeedsYou('chapter', ME, null, NOW)).asks[0],
    ).toEqual({
      kind: 'poll',
      message_id: 'p',
      thread_root_id: 'root',
      channel_id: 'social',
      channel_name: 'social',
      channel_type: 'PUBLIC',
      title: 'Question p',
      closes_at: hoursFromNow(3),
      created_at: hoursFromNow(-2),
    });
  });

  it('leaves out what is not the caller’s to answer', async () => {
    expect(
      await idsOf(
        setup({
          polls: [
            poll('mine', null, { sender_id: ME }),
            poll('from-blocked', null, { sender_id: 'blocked' }),
            poll('unreadable', null, { channel_id: 'exec' }),
            poll('closed', hoursFromNow(-1)),
            poll('voted', null),
          ],
          votes: [
            {
              message_id: 'voted',
              payload: { option_id: 'a' },
              created_at: hoursFromNow(-1),
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it('drops a card with no closing time after 14 days, and keeps one that closes', async () => {
    const old = { created_at: hoursFromNow(-15 * 24) };
    expect(
      await idsOf(
        setup({
          polls: [
            poll('old', null, old),
            poll('old-but-closes', hoursFromNow(24), old),
            poll('recent', null, { created_at: hoursFromNow(-13 * 24) }),
          ],
        }),
      ),
    ).toEqual(['old-but-closes', 'recent']);
  });

  it('leaves out a hidden card, until the hide ends', async () => {
    const cards = {
      polls: [poll('p1', null), poll('p2', null)],
      signups: [signup('s1', null)],
    };
    const snooze = (kind: 'poll' | 'signup', id: string, until: string) => ({
      user_id: ME,
      chapter_id: 'chapter',
      kind,
      item_id: id,
      until,
      created_at: hoursFromNow(-2),
    });
    expect(
      await idsOf(
        setup(cards, {
          snoozes: [
            snooze('poll', 'p1', hoursFromNow(24)),
            snooze('signup', 's1', hoursFromNow(24)),
            snooze('poll', 'p2', hoursFromNow(-1)),
          ],
        }),
      ),
    ).toEqual(['p2']);
  });

  it('caps the list', async () => {
    const polls = Array.from({ length: NEEDS_YOU_ASK_LIMIT + 5 }, (_, i) =>
      poll(`p${i}`, null),
    );
    expect(await idsOf(setup({ polls }))).toHaveLength(NEEDS_YOU_ASK_LIMIT);
  });

  it('reads no polls while the chapter has Polls off', async () => {
    const { service, readActivityCards } = setup({});
    await service.getNeedsYou('chapter', ME, { polls: false }, NOW);
    expect(readActivityCards).toHaveBeenCalledWith(
      'chapter',
      ME,
      expect.objectContaining({ polls: false, cards: true }),
    );
  });

  it('lists the reminders under the same channel and block rules', async () => {
    const reminders = [{ id: 'stored' }] as never;
    const { service, listFor } = setup({}, { reminders });
    const view = await service.getNeedsYou('chapter', ME, null, NOW);
    expect(view.reminders).toEqual([{ id: 'reminder-1' }]);
    expect(listFor).toHaveBeenCalledWith(
      reminders,
      NOW.getTime(),
      expect.objectContaining({ blockedUserIds: ['blocked'] }),
    );
  });

  describe('the vote on bids (#7674)', () => {
    const waiting = {
      vote_id: 'vote-1',
      mode: 'until',
      closes_at: hoursFromNow(24),
      left: 3,
    };

    it('serves the running vote while names in it wait on the caller', async () => {
      const { service, waitingOn } = setup({});
      waitingOn.mockResolvedValue(waiting);
      expect(
        (await service.getNeedsYou('chapter', ME, null, NOW)).bid_vote,
      ).toEqual(waiting);
      expect(waitingOn).toHaveBeenCalledWith('chapter', ME);
    });

    it('reads no vote while the chapter has Recruitment off', async () => {
      const { service, waitingOn } = setup({});
      waitingOn.mockResolvedValue(waiting);
      expect(
        (await service.getNeedsYou('chapter', ME, { rush: false }, NOW))
          .bid_vote,
      ).toBeNull();
      expect(waitingOn).not.toHaveBeenCalled();
    });

    it('serves the rest when the vote can’t be read', async () => {
      const report = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      const { service, waitingOn } = setup({ polls: [poll('p', null)] });
      waitingOn.mockRejectedValue(new Error('down'));
      const view = await service.getNeedsYou('chapter', ME, null, NOW);
      expect(view.bid_vote).toBeNull();
      expect(view.asks.map((ask) => ask.message_id)).toEqual(['p']);
      expect(view.reminders).toEqual([{ id: 'reminder-1' }]);
      expect(report).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ level: 'error', site: 'needs-you-bid-vote' }),
      );
      report.mockRestore();
    });
  });

  it('fails whole when a chat read fails, so a client keeps the list it has', async () => {
    const { service, readMember } = setup({ polls: [poll('p', null)] });
    readMember.mockRejectedValue(new Error('down'));
    await expect(service.getNeedsYou('chapter', ME, null, NOW)).rejects.toThrow(
      'down',
    );
  });
});
