import {
  ChatReminderSweepService,
  REMINDER_NOTIFICATION_CATEGORY,
  REMINDER_SWEEP_BATCH,
  REMINDER_SWEEP_MAX_BATCHES,
} from './chat-reminder-sweep.service';
import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import type { StoredChatMessageReminder } from '#domain/repositories/chat-message-reminder.repository.interface';
import type { StoredReminderMessage } from '#domain/repositories/chat-message-reminder.repository.interface';
import {
  SPRING_LINE,
  SPRING_TOKEN,
  buildEventNames,
  spring,
} from '#test/helpers/chat-event-names.fixture';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';
import { workDue } from '#test/helpers/scheduled-work-probe.stub';

const NOW = Date.parse('2026-11-14T12:00:00.000Z');
const AT = new Date(NOW).toISOString();

const message = (
  overrides: Partial<StoredReminderMessage> = {},
): StoredReminderMessage => ({
  id: 'msg-1',
  channel_id: 'ch-1',
  sender_id: 'author',
  author_name: null,
  author_avatar_path: null,
  author_external_id: null,
  content: 'dues are due Friday',
  is_deleted: false,
  thread_root_id: null,
  forwarded_from: null,
  created_at: '2026-11-13T00:00:00.000Z',
  ...overrides,
});

const reminder = (
  overrides: Partial<StoredChatMessageReminder> = {},
): StoredChatMessageReminder => ({
  id: 'rem-1',
  user_id: 'member',
  message_id: 'msg-1',
  chapter_id: 'chap-1',
  remind_at: '2026-11-14T11:59:00.000Z',
  fired_at: null,
  created_at: '2026-11-14T11:00:00.000Z',
  updated_at: '2026-11-14T11:00:00.000Z',
  message: message(),
  ...overrides,
});

function build(
  due: StoredChatMessageReminder[] = [reminder()],
  eventNames = buildEventNames().eventNames,
) {
  const reminderRepo = {
    upsert: jest.fn(),
    delete: jest.fn(),
    findDue: jest.fn().mockResolvedValue(due),
    claimDue: jest.fn().mockResolvedValue(true),
  };
  const channelAccess = {
    readable: jest.fn().mockResolvedValue({ id: 'ch-1', name: 'general' }),
  };
  const chatBlocks = { listBlockedUserIds: jest.fn().mockResolvedValue([]) };
  const notificationService = {
    notifyUser: jest.fn().mockResolvedValue(undefined),
  };
  const sweep = new ChatReminderSweepService(
    reminderRepo,
    channelAccess as never,
    chatBlocks as never,
    eventNames,
    notificationService as never,
    workDue(),
  );
  return {
    sweep,
    reminderRepo,
    channelAccess,
    chatBlocks,
    notificationService,
  };
}

describe('ChatReminderSweepService', () => {
  it('claims each due reminder at the time it read, then pushes it to its member', async () => {
    const { sweep, reminderRepo, channelAccess, notificationService } = build();

    expect(await sweep.sweep(NOW)).toEqual({ fired: 1, pushed: 1 });

    expect(reminderRepo.findDue).toHaveBeenCalledWith(AT, REMINDER_SWEEP_BATCH);
    expect(reminderRepo.claimDue).toHaveBeenCalledWith(reminder(), AT);
    expect(channelAccess.readable).toHaveBeenCalledWith(
      'ch-1',
      'chap-1',
      'member',
    );
    expect(notificationService.notifyUser).toHaveBeenCalledWith(
      'member',
      'chap-1',
      {
        title: 'Reminder',
        body: 'dues are due Friday',
        category: REMINDER_NOTIFICATION_CATEGORY,
        data: {
          target: { screen: 'chat', channelId: 'ch-1' },
          reminder: true,
          senderId: 'author',
          messageId: 'msg-1',
        },
        chatMessageId: 'msg-1',
      },
    );
  });

  it.each([
    ['names an event that invites its member', BASE_ROLE.actives, SPRING_LINE],
    [
      'says "an event" of one that leaves them out',
      BASE_ROLE.alumni,
      'an event',
    ],
  ])('%s', async (_label, role, body) => {
    const { sweep, notificationService } = build(
      [reminder({ message: message({ content: SPRING_TOKEN }) })],
      buildEventNames({ events: [spring()], roles: [role] }).eventNames,
    );
    await sweep.sweep(NOW);
    expect(notificationService.notifyUser.mock.calls[0][2].body).toBe(body);
  });

  it('still pushes, with "an event", when the events can’t be read', async () => {
    const events = buildEventNames({ roles: [BASE_ROLE.actives] });
    events.eventRepo.findByIds.mockRejectedValue(new Error('down'));
    const { sweep, notificationService } = build(
      [reminder({ message: message({ content: SPRING_TOKEN }) })],
      events.eventNames,
    );
    expect(await sweep.sweep(NOW)).toEqual({ fired: 1, pushed: 1 });
    expect(notificationService.notifyUser.mock.calls[0][2].body).toBe(
      'an event',
    );
  });

  it('opens a thread reply’s thread', async () => {
    const { sweep, notificationService } = build([
      reminder({ message: message({ thread_root_id: 'root-1' }) }),
    ]);
    await sweep.sweep(NOW);
    expect(notificationService.notifyUser.mock.calls[0][2].data.target).toEqual(
      { screen: 'chat', channelId: 'ch-1', threadRootId: 'root-1' },
    );
  });

  it('sends nothing for a reminder another replica claimed first', async () => {
    const { sweep, reminderRepo, notificationService } = build();
    reminderRepo.claimDue.mockResolvedValue(false);

    expect(await sweep.sweep(NOW)).toEqual({ fired: 0, pushed: 0 });
    expect(notificationService.notifyUser).not.toHaveBeenCalled();
  });

  it('fires without a push when the member can no longer read the channel', async () => {
    const { sweep, channelAccess, notificationService } = build();
    channelAccess.readable.mockResolvedValue(null);

    expect(await sweep.sweep(NOW)).toEqual({ fired: 1, pushed: 0 });
    expect(notificationService.notifyUser).not.toHaveBeenCalled();
  });

  it('does not quote a blocked author, nor tie the row to the message an edit would rewrite it from', async () => {
    const { sweep, chatBlocks, notificationService } = build();
    chatBlocks.listBlockedUserIds.mockResolvedValue(['author']);
    await sweep.sweep(NOW);
    const payload = notificationService.notifyUser.mock.calls[0][2];
    expect(payload.body).toBe('You asked to be reminded about a message');
    expect(payload).not.toHaveProperty('chatMessageId');
    // Named as the author's, so the inbox withholds it as it does their chat.
    expect(payload.data.senderId).toBe('author');
  });

  it('names the member as sender for an imported author, so a block list never hides it', async () => {
    const { sweep, notificationService } = build([
      reminder({ message: message({ sender_id: null }) }),
    ]);
    await sweep.sweep(NOW);
    expect(notificationService.notifyUser.mock.calls[0][2].data.senderId).toBe(
      'member',
    );
  });

  it('says a deleted message was deleted rather than quoting its placeholder', async () => {
    const { sweep, notificationService } = build([
      reminder({
        message: message({ is_deleted: true, content: '[message deleted]' }),
      }),
    ]);
    await sweep.sweep(NOW);
    const payload = notificationService.notifyUser.mock.calls[0][2];
    expect(payload.body).toBe('The message you asked about was deleted');
    // Tied to a deleted message, the row would be dropped on insert by
    // `notifications_skip_deleted_message`, and so would its push.
    expect(payload).not.toHaveProperty('chatMessageId');
  });

  it('reports a failed push and carries on with the next reminder', async () => {
    const reported = jest
      .spyOn(caughtFailure, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    const { sweep, notificationService } = build([
      reminder(),
      reminder({ id: 'rem-2', message_id: 'msg-2' }),
    ]);
    notificationService.notifyUser
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce(undefined);

    expect(await sweep.sweep(NOW)).toEqual({ fired: 2, pushed: 1 });
    expect(reported).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ site: 'chat-reminder-push' }),
    );
    reported.mockRestore();
  });

  it('keeps reading while a read comes back full, and stops at a short one', async () => {
    const full = Array.from({ length: REMINDER_SWEEP_BATCH }, (_, i) =>
      reminder({ id: `rem-${i}` }),
    );
    const { sweep, reminderRepo } = build();
    reminderRepo.findDue
      .mockResolvedValueOnce(full)
      .mockResolvedValueOnce([reminder({ id: 'rem-last' })]);

    expect(await sweep.sweep(NOW)).toEqual({
      fired: REMINDER_SWEEP_BATCH + 1,
      pushed: REMINDER_SWEEP_BATCH + 1,
    });
    expect(reminderRepo.findDue).toHaveBeenCalledTimes(2);
  });

  it('stops after its last read in a tick even while reads stay full', async () => {
    const full = Array.from({ length: REMINDER_SWEEP_BATCH }, (_, i) =>
      reminder({ id: `rem-${i}` }),
    );
    const { sweep, reminderRepo } = build();
    reminderRepo.findDue.mockResolvedValue(full);
    // Every claim lost to another replica: nothing fires, nothing loops forever.
    reminderRepo.claimDue.mockResolvedValue(false);

    await sweep.sweep(NOW);
    expect(reminderRepo.findDue).toHaveBeenCalledTimes(
      REMINDER_SWEEP_MAX_BATCHES,
    );
  });

  it('runs one tick at a time on a replica', async () => {
    const { sweep, reminderRepo } = build([]);
    let release!: () => void;
    reminderRepo.findDue.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve([]);
      }),
    );
    const first = sweep.handleReminderSweep();
    await sweep.handleReminderSweep();
    release();
    await first;
    expect(reminderRepo.findDue).toHaveBeenCalledTimes(1);
  });
});
