import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import type {
  ActivityCardReads,
  ChatChannelView,
  ChatMessage,
} from '#domain/entities/chat.entity';
import type { IActivityItemReadRepository } from '#domain/repositories/activity-item-read.repository.interface';
import type { CouncilAskService } from './affiliation/council-ask.service';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { ChatBlockService } from './chat-block.service';
import type { ChatReminderService } from './chat-reminder.service';
import type { ChatChannelListService } from './chat-channel-list.service';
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
  const councilsWaitingOn = jest
    .fn()
    .mockResolvedValue({ invites: [], requests: [] });
  const waitingOn = jest.fn().mockResolvedValue(null);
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
    { waitingOn: councilsWaitingOn } as unknown as CouncilAskService,
    { waitingOn } as unknown as RushBidVoteService,
  );
  return {
    service,
    readActivityCards,
    readMember,
    listFor,
    councilsWaitingOn,
    waitingOn,
  };
}

const idsOf = async (built: ReturnType<typeof setup>) =>
  (await built.service.getNeedsYou('chapter', ME, null, NOW)).asks.map(
    (ask) => ask.message_id,
  );

describe('ActivityNeedsYouService', () => {
  it('carries the council invites and requests the caller can answer', async () => {
    const built = setup({});
    const councils = {
      invites: [{ link_id: 'invite' }],
      requests: [{ link_id: 'request' }],
    };
    built.councilsWaitingOn.mockResolvedValue(councils);
    const view = await built.service.getNeedsYou('chapter', ME, null, NOW);
    expect(built.councilsWaitingOn).toHaveBeenCalledWith('chapter', ME);
    expect(view.council_invites).toEqual(councils.invites);
    expect(view.council_requests).toEqual(councils.requests);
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
