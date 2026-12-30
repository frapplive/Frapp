import type { ChatMessage } from '#domain/entities/chat.entity';
import type { Event } from '#domain/entities/event.entity';
import { ChatFindTimeService } from './chat-find-time.service';
import type { ChannelAccessService } from './channel-access.service';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('ChatFindTimeService.schedule (#6335)', () => {
  const card = {
    title: 'Formal planning',
    duration_minutes: 60,
    options: [
      { id: 'a', starts_at: '2099-01-01T19:00:00.000Z' },
      { id: 'b', starts_at: '2099-01-02T19:00:00.000Z' },
      { id: 'c', starts_at: '2099-01-03T19:00:00.000Z' },
    ],
  };
  const message = {
    id: 'msg-1',
    channel_id: 'chan-1',
    sender_id: 'organizer',
    kind: 'find_time',
    is_deleted: false,
    payload: card,
  } as unknown as ChatMessage;
  const event = { id: 'ev-1', created_by: 'organizer' } as Event;

  let messageRepo: {
    findById: jest.Mock;
    updateIfLiveAndUnscheduled: jest.Mock;
  };
  let eventRepo: { findById: jest.Mock };
  let channelAccess: { assertMessageAccess: jest.Mock };
  let service: ChatFindTimeService;

  beforeEach(() => {
    messageRepo = {
      findById: jest.fn().mockResolvedValue(message),
      updateIfLiveAndUnscheduled: jest
        .fn()
        .mockImplementation((_id: string, data: Partial<ChatMessage>) =>
          Promise.resolve({ ...message, ...data }),
        ),
    };
    eventRepo = { findById: jest.fn().mockResolvedValue(event) };
    channelAccess = {
      assertMessageAccess: jest.fn((id: string) => messageRepo.findById(id)),
    };
    service = new ChatFindTimeService(
      messageRepo as never,
      eventRepo as never,
      channelAccess as unknown as ChannelAccessService,
    );
  });

  const schedule = (
    userId = 'organizer',
    canModerate = false,
    enabledModules: Record<string, boolean> | null = null,
  ) =>
    service.schedule(
      'msg-1',
      'chapter-1',
      userId,
      { option_id: 'b', event_id: 'ev-1' },
      () => Promise.resolve(canModerate),
      enabledModules,
    );

  it('links the event, records the time and closes the card', async () => {
    const result = await schedule();
    expect(channelAccess.assertMessageAccess).toHaveBeenCalledWith(
      'msg-1',
      'chapter-1',
      'organizer',
      'close',
    );
    expect(eventRepo.findById).toHaveBeenCalledWith('ev-1', 'chapter-1');
    const written =
      messageRepo.updateIfLiveAndUnscheduled.mock.calls[0][1].payload;
    expect(written).toEqual(
      expect.objectContaining({
        ...card,
        scheduled_option_id: 'b',
        event_id: 'ev-1',
        closed_by: 'organizer',
      }),
    );
    expect(typeof written.closed_at).toBe('string');
    expect(result.payload).toEqual(written);
  });

  it('keeps an earlier close as it was', async () => {
    messageRepo.findById.mockResolvedValue({
      ...message,
      payload: { ...card, closed_at: '2026-01-01T00:00:00Z', closed_by: 'x' },
    });
    await schedule();
    const written =
      messageRepo.updateIfLiveAndUnscheduled.mock.calls[0][1].payload;
    expect(written.closed_at).toBe('2026-01-01T00:00:00Z');
    expect(written.closed_by).toBe('x');
  });

  it('lets a channels:manage holder schedule someone else’s card', async () => {
    eventRepo.findById.mockResolvedValue({ ...event, created_by: 'officer' });
    await expect(schedule('officer', true)).resolves.toBeDefined();
  });

  it('refuses anyone else', async () => {
    await expect(schedule('member', false)).rejects.toThrow(NotAllowedError);
    expect(messageRepo.updateIfLiveAndUnscheduled).not.toHaveBeenCalled();
  });

  it('refuses an event the caller didn’t make', async () => {
    eventRepo.findById.mockResolvedValue({ ...event, created_by: 'someone' });
    await expect(schedule()).rejects.toThrow(NotAllowedError);
  });

  it('refuses an event outside the chapter', async () => {
    eventRepo.findById.mockResolvedValue(null);
    await expect(schedule()).rejects.toThrow(NotFoundError);
  });

  it('refuses a card already scheduled', async () => {
    messageRepo.findById.mockResolvedValue({
      ...message,
      payload: { ...card, event_id: 'ev-0' },
    });
    await expect(schedule()).rejects.toThrow(ConflictError);
  });

  it('refuses a time the card doesn’t list', async () => {
    await expect(
      service.schedule('msg-1', 'chapter-1', 'organizer', {
        option_id: 'zz',
        event_id: 'ev-1',
      }),
    ).rejects.toThrow('Invalid time: zz');
  });

  it('refuses another kind of card and a deleted one', async () => {
    messageRepo.findById.mockResolvedValue({ ...message, kind: 'poll' });
    await expect(schedule()).rejects.toThrow(InvalidInputError);
    messageRepo.findById.mockResolvedValue({ ...message, is_deleted: true });
    await expect(schedule()).rejects.toThrow('deleted');
  });

  it('refuses when a delete lands before the write', async () => {
    messageRepo.updateIfLiveAndUnscheduled.mockResolvedValue(null);
    messageRepo.findById
      .mockResolvedValueOnce(message)
      .mockResolvedValueOnce({ ...message, is_deleted: true });
    await expect(schedule()).rejects.toThrow('deleted');
  });

  // The write is guarded on the card linking no event, so a second Schedule
  // racing the first can't link a second event over it.
  it('refuses a Schedule that lost the race to another', async () => {
    messageRepo.updateIfLiveAndUnscheduled.mockResolvedValue(null);
    await expect(schedule()).rejects.toThrow(ConflictError);
  });

  it('keeps a close at the card’s end time as it was', async () => {
    messageRepo.findById.mockResolvedValue({
      ...message,
      payload: { ...card, closes_at: '2020-01-01T00:00:00.000Z' },
    });
    await schedule();
    const written =
      messageRepo.updateIfLiveAndUnscheduled.mock.calls[0][1].payload;
    expect(written.closed_at).toBeUndefined();
    expect(written.closed_by).toBeUndefined();
    expect(written.event_id).toBe('ev-1');
  });

  it('is frozen with the Events module', async () => {
    await expect(
      schedule('organizer', false, { events: false }),
    ).rejects.toThrow(NotAllowedError);
    expect(messageRepo.updateIfLiveAndUnscheduled).not.toHaveBeenCalled();
  });
});
