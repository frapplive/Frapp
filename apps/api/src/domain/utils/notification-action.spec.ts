import {
  notificationActionRef,
  serviceHoursActionData,
} from './notification-action';

describe('notificationActionRef', () => {
  it('reads a logged-hours row from the action its sender wrote', () => {
    expect(
      notificationActionRef({
        data: {
          target: { screen: 'activity', view: 'hours', entryId: 'entry-1' },
          action: serviceHoursActionData('entry-1', 'user-1'),
        },
      }),
    ).toEqual({ type: 'service_hours', entryId: 'entry-1', userId: 'user-1' });
  });

  it('reads an excuse ask from what its row has carried since #4686', () => {
    expect(
      notificationActionRef({
        data: {
          target: { screen: 'events', eventId: 'event-1' },
          excuseUserId: 'user-1',
          chapterId: 'chapter-1',
        },
      }),
    ).toEqual({ type: 'excuse', eventId: 'event-1', userId: 'user-1' });
  });

  it.each([
    [
      'the decision told to the member',
      { target: { screen: 'events', eventId: 'event-1' } },
    ],
    [
      'an excuse id on a row that names no event',
      { target: { screen: 'events' }, excuseUserId: 'user-1' },
    ],
    [
      'an excuse id on another screen',
      {
        target: { screen: 'chat', eventId: 'event-1' },
        excuseUserId: 'user-1',
      },
    ],
    [
      'an action of a type nothing answers',
      { action: { type: 'task', entryId: 'x', userId: 'y' } },
    ],
    [
      'a logged-hours action missing its entry',
      { action: { type: 'service_hours', userId: 'user-1' } },
    ],
    [
      'a logged-hours action whose ids are not strings',
      { action: { type: 'service_hours', entryId: 7, userId: null } },
    ],
    [
      'a chat row',
      { target: { screen: 'chat', channelId: 'c-1' }, senderId: 'user-1' },
    ],
    ['no data at all', null],
    ['data that is a list', []],
  ])('is null for %s', (_name, data) => {
    expect(
      notificationActionRef({ data: data as Record<string, unknown> }),
    ).toBeNull();
  });
});
