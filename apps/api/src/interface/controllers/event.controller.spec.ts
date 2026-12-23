import { EventController } from './event.controller';
import type { EventService } from '../../application/services/event.service';
import { EventChannelService } from '../../application/services/event-channel.service';

/** No create or update here names a channel, so its check passes. */
const CHANNELS = {
  assertShowsIn: jest.fn().mockResolvedValue(undefined),
} as unknown as EventChannelService;

// #4808: the event read says when check-in needs an officer's code, so web
// says to scan rather than offering a Check in the server refuses.
describe('EventController.getOne', () => {
  it('adds check_in_needs_code from the live screens', async () => {
    const findById = jest
      .fn()
      .mockResolvedValue({ id: 'evt-1', chapter_id: 'ch-1', name: 'Meeting' });
    const checkInNeedsCode = jest.fn().mockResolvedValue(true);
    const organizerPowers = jest.fn().mockResolvedValue({
      can_take_attendance: true,
      can_decide_excuses: false,
    });
    const controller = new EventController(
      {
        findById,
        checkInNeedsCode,
        organizerPowers,
      } as unknown as EventService,
      CHANNELS,
    );

    await expect(
      controller.getOne('ch-1', 'evt-1', 'user-1', { hours: false }),
    ).resolves.toEqual({
      id: 'evt-1',
      chapter_id: 'ch-1',
      name: 'Meeting',
      check_in_needs_code: true,
      can_take_attendance: true,
      can_decide_excuses: false,
    });
    expect(findById).toHaveBeenCalledWith('evt-1', 'ch-1', 'user-1');
    expect(checkInNeedsCode).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'evt-1', chapter_id: 'ch-1' }),
      'user-1',
    );
    // #7000: who takes attendance comes from the server's one rule.
    expect(organizerPowers).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'evt-1' }),
      'ch-1',
      'user-1',
      { hours: false },
    );
  });

  it('reads no screens for an event the viewer cannot see', async () => {
    const findById = jest.fn().mockRejectedValue(new Error('Event not found'));
    const checkInNeedsCode = jest.fn();
    const controller = new EventController(
      {
        findById,
        checkInNeedsCode,
      } as unknown as EventService,
      CHANNELS,
    );

    await expect(
      controller.getOne('ch-1', 'evt-1', 'user-1', { hours: false }),
    ).rejects.toThrow('Event not found');
    expect(checkInNeedsCode).not.toHaveBeenCalled();
  });
});

// #8187: the composer's event card, shared as the member.
describe('EventController.share', () => {
  it('shares the event with the note, and answers card_posted', async () => {
    const shareToChat = jest.fn().mockResolvedValue(undefined);
    const controller = new EventController(
      { shareToChat } as unknown as EventService,
      CHANNELS,
    );
    const picks = [{ user_id: 'user-3', label: 'Sam Lee' }];

    await expect(
      controller.share('ch-1', 'user-1', 'evt-1', {
        channel_id: 'chan-1',
        client_message_id: 'cmid-1',
        content: 'Who is in, @Sam Lee?',
        mention_picks: picks,
      }),
    ).resolves.toEqual({ card_posted: true });
    expect(shareToChat).toHaveBeenCalledWith('evt-1', 'ch-1', 'user-1', {
      channel_id: 'chan-1',
      client_message_id: 'cmid-1',
      content: 'Who is in, @Sam Lee?',
      mention_picks: picks,
    });
  });

  it('posts nothing when the service refuses', async () => {
    const shareToChat = jest
      .fn()
      .mockRejectedValue(new Error('Event not found'));
    const controller = new EventController(
      { shareToChat } as unknown as EventService,
      CHANNELS,
    );
    await expect(
      controller.share('ch-1', 'user-1', 'evt-1', {
        channel_id: 'chan-1',
        client_message_id: 'cmid-1',
      }),
    ).rejects.toThrow('Event not found');
  });
});

// #8279: who a share would leave out, and Invite from the composer.
describe('EventController reach and invite', () => {
  it('answers the channel reach from the event and channel asked about', async () => {
    const reach = jest.fn().mockResolvedValue({
      members: 2,
      left_out: ['user-2'],
      can_invite: true,
      can_require: false,
    });
    const controller = new EventController(
      {} as unknown as EventService,
      { reach } as unknown as EventChannelService,
    );
    await expect(
      controller.channelReach('ch-1', 'user-1', 'evt-1', {
        channel_id: 'chan-1',
      }),
    ).resolves.toMatchObject({ left_out: ['user-2'] });
    expect(reach).toHaveBeenCalledWith('ch-1', 'user-1', 'evt-1', 'chan-1');
  });

  it('invites as asked', async () => {
    const invite = jest.fn().mockResolvedValue({ id: 'evt-1' });
    const controller = new EventController(
      { invite } as unknown as EventService,
      CHANNELS,
    );
    await controller.invite('ch-1', 'user-1', 'evt-1', {
      user_ids: ['user-2'],
      as: 'optional',
    });
    expect(invite).toHaveBeenCalledWith(
      'evt-1',
      'ch-1',
      'user-1',
      ['user-2'],
      'optional',
    );
  });
});
