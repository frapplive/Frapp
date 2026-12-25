import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { NotificationService } from './notification.service';
import type { RbacService } from './rbac.service';
import { RushSignupsCardService } from './rush-signups-card.service';
import type { RushSettingsService } from './rush-settings.service';

const CHAPTER = 'chapter-1';
const CHANNEL = { id: 'chan-1', name: 'exec-recruitment' };
/** 11:30 PM on Monday in New York; already Tuesday in UTC. */
const LATE_MONDAY = new Date('2026-12-22T04:30:00.000Z');

function setup() {
  const messages = {
    insertIdempotent: jest.fn().mockResolvedValue('inserted'),
    findByClientMessageId: jest.fn().mockResolvedValue({ id: 'msg-1' }),
    updateIfLive: jest.fn().mockResolvedValue({ id: 'msg-1' }),
  };
  const settings = {
    cardChannelCheck: jest.fn().mockResolvedValue({
      status: 'postable',
      channel: CHANNEL,
      readerIds: ['u1', 'u2', 'u3'],
    }),
    claimCardChannelWarning: jest.fn().mockResolvedValue(true),
    releaseCardChannelWarning: jest.fn().mockResolvedValue(undefined),
  };
  const notifications = {
    timeZonesFor: jest.fn().mockResolvedValue(
      new Map([
        ['u1', 'America/New_York'],
        ['u2', 'America/New_York'],
        ['u3', 'Asia/Tokyo'],
      ]),
    ),
    notifyMembers: jest
      .fn()
      .mockResolvedValue({ insertedUserIds: ['chair', 'president'] }),
  };
  const member = (user_id: string, ...permissions: string[]) => ({
    user_id,
    permissions: new Set(permissions),
    role_ids: [],
  });
  const rbac = {
    getChapterMemberAccess: jest.fn().mockResolvedValue([
      member('chair', 'members:view', 'rush:view', 'rush:manage'),
      // Can't open Recruitment, so the notice would lead them nowhere.
      member('no-view', 'members:view', 'rush:manage'),
      member('member', 'members:view', 'rush:view'),
      member('president', '*'),
    ]),
  };
  const service = new RushSignupsCardService(
    messages as unknown as IChatMessageRepository,
    settings as unknown as RushSettingsService,
    notifications as unknown as NotificationService,
    rbac as unknown as RbacService,
  );
  return { service, messages, settings, notifications, rbac, member };
}

describe("RushSignupsCardService: the day's card", () => {
  it("posts one card for the day on the readers' clock, naming nobody", async () => {
    const { service, messages } = setup();
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    expect(messages.insertIdempotent).toHaveBeenCalledWith({
      channel_id: 'chan-1',
      sender_id: SYSTEM_SENDER_ID,
      type: 'TEXT',
      kind: 'rush_signups',
      content: 'Sign-ups on Monday, December 21',
      payload: {
        day: '2026-12-21',
        starts_at: '2026-12-21T05:00:00.000Z',
        ends_at: '2026-12-22T05:00:00.000Z',
        newest_at: LATE_MONDAY.toISOString(),
      },
      client_message_id: 'rush-signups:2026-12-21',
    });
    expect(messages.updateIfLive).not.toHaveBeenCalled();
  });

  it("marks the day's card with a later sign-up instead of posting again", async () => {
    const { service, messages } = setup();
    messages.insertIdempotent.mockResolvedValue('duplicate');
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    expect(messages.findByClientMessageId).toHaveBeenCalledWith(
      'chan-1',
      SYSTEM_SENDER_ID,
      'rush-signups:2026-12-21',
    );
    expect(messages.updateIfLive).toHaveBeenCalledWith('msg-1', {
      payload: expect.objectContaining({
        newest_at: LATE_MONDAY.toISOString(),
      }),
    });
  });

  it('covers a day the clocks change on, end to end', async () => {
    const { service, messages } = setup();
    await service.addSignUp(CHAPTER, new Date('2026-11-01T17:00:00.000Z'));
    expect(messages.insertIdempotent.mock.calls[0][0].payload).toMatchObject({
      day: '2026-11-01',
      starts_at: '2026-11-01T04:00:00.000Z',
      ends_at: '2026-11-02T05:00:00.000Z',
    });
  });

  it('settles a tie the same way each time, and falls back with no zone', async () => {
    const { service, messages, notifications } = setup();
    notifications.timeZonesFor.mockResolvedValue(
      new Map([
        ['u1', 'Asia/Tokyo'],
        ['u2', 'America/Chicago'],
      ]),
    );
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    notifications.timeZonesFor.mockResolvedValue(new Map([['u1', null]]));
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    expect(
      messages.insertIdempotent.mock.calls.map(
        ([row]) => (row.payload as { starts_at: string }).starts_at,
      ),
    ).toEqual(['2026-12-21T06:00:00.000Z', '2026-12-21T05:00:00.000Z']);
  });

  it('posts nothing with no channel', async () => {
    const { service, settings, messages, notifications } = setup();
    settings.cardChannelCheck.mockResolvedValue({ status: 'none' });
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    expect(messages.insertIdempotent).not.toHaveBeenCalled();
    expect(notifications.notifyMembers).not.toHaveBeenCalled();
  });

  it('never throws: the sign-up stands without the card', async () => {
    const { service, messages } = setup();
    messages.insertIdempotent.mockRejectedValue(new Error('chat down'));
    await expect(
      service.addSignUp(CHAPTER, LATE_MONDAY),
    ).resolves.toBeUndefined();
  });
});

describe('RushSignupsCardService: a channel that opened up', () => {
  const opened = () => {
    const kit = setup();
    kit.settings.cardChannelCheck.mockResolvedValue({
      status: 'not_private',
      channel: CHANNEL,
    });
    return kit;
  };

  it('posts nothing and tells whoever can pick another channel, once', async () => {
    const { service, messages, settings, notifications } = opened();
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    expect(messages.insertIdempotent).not.toHaveBeenCalled();
    expect(notifications.notifyMembers).toHaveBeenCalledWith(
      CHAPTER,
      ['chair', 'president'],
      expect.objectContaining({
        title: 'Recruitment cards stopped',
        // No switch mutes it (`notification-categories.ts`).
        category: 'rush',
        data: { target: { screen: 'rush_settings' } },
      }),
    );
    // A manager may not be able to read the channel, so it isn't named.
    expect(
      JSON.stringify(notifications.notifyMembers.mock.calls[0]),
    ).not.toContain(CHANNEL.name);
    expect(settings.releaseCardChannelWarning).not.toHaveBeenCalled();

    settings.claimCardChannelWarning.mockResolvedValue(false);
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    expect(notifications.notifyMembers).toHaveBeenCalledTimes(1);
  });

  it('gives the notice back when it failed, reached nobody, or had nobody to go to', async () => {
    const { service, settings, notifications, rbac, member } = opened();
    notifications.notifyMembers.mockRejectedValueOnce(new Error('push down'));
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    // `notifyMembers` reports a failed write in its result, not by throwing.
    notifications.notifyMembers.mockResolvedValueOnce({ insertedUserIds: [] });
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    rbac.getChapterMemberAccess.mockResolvedValue([
      member('member', 'rush:view'),
    ]);
    await service.addSignUp(CHAPTER, LATE_MONDAY);
    expect(settings.releaseCardChannelWarning.mock.calls).toEqual([
      [CHAPTER, 'chan-1'],
      [CHAPTER, 'chan-1'],
      [CHAPTER, 'chan-1'],
    ]);
  });
});
