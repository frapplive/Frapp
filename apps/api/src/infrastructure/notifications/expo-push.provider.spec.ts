import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

const mockChunkPushNotifications = jest.fn();
const mockSendPushNotificationsAsync = jest.fn();
const mockIsExpoPushToken = jest.fn();
const mockChunkPushNotificationReceiptIds = jest.fn();
const mockGetPushNotificationReceiptsAsync = jest.fn();

jest.mock('expo-server-sdk', () => {
  const MockExpo = Object.assign(
    jest.fn().mockImplementation(() => ({
      chunkPushNotifications: mockChunkPushNotifications,
      sendPushNotificationsAsync: mockSendPushNotificationsAsync,
      chunkPushNotificationReceiptIds: mockChunkPushNotificationReceiptIds,
      getPushNotificationReceiptsAsync: mockGetPushNotificationReceiptsAsync,
    })),
    { isExpoPushToken: mockIsExpoPushToken },
  );
  return { __esModule: true, default: MockExpo, Expo: MockExpo };
});

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);
const captureMessage = jest.mocked(Sentry.captureMessage);

// Imported after the mock so the provider's `new Expo()` field picks it up.
import { ExpoPushProvider, redactPushTokens } from './expo-push.provider';
import type { PushTarget } from '#domain/adapters/notification.interface';
import { resetCaughtFailureThrottle } from '../observability/caught-failure-throttle';
import { rowsWritten } from '#test/helpers/written-rows';

const VALID_A = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const VALID_B = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]';
const VALID_C = 'ExponentPushToken[cccccccccccccccccccccc]';

/** Devices whose builds don't draw chat pushes themselves: today's message. */
function to(...tokens: string[]): PushTarget[] {
  return tokens.map((token) => ({ token, drawsChatPushes: false }));
}

/** Parse the single `push_delivery` record emitted by a send. */
function recordFrom(spy: jest.SpyInstance): Record<string, unknown> {
  const records = spy.mock.calls
    .map((call) => String(call[0]))
    .filter((line) => line.startsWith('{"event":"push_delivery"'));
  expect(records).toHaveLength(1);
  return JSON.parse(records[0]) as Record<string, unknown>;
}

/** The provider-error lines a send logged, joined. */
function providerErrorLines(spy: jest.SpyInstance): string {
  return spy.mock.calls
    .map((call) => String(call[0]))
    .filter((line) => line.startsWith('push_delivery provider error'))
    .join('\n');
}

describe('ExpoPushProvider', () => {
  let provider: ExpoPushProvider;
  let logSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    resetCaughtFailureThrottle();

    logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    // Mirrors the real `Expo.isExpoPushToken` predicate, bare-UUID arm
    // included — that arm is why redaction can't rely on token shape.
    mockIsExpoPushToken.mockImplementation(
      (t: unknown) =>
        typeof t === 'string' &&
        (((t.startsWith('ExponentPushToken[') ||
          t.startsWith('ExpoPushToken[')) &&
          t.endsWith(']')) ||
          /^[a-z\d]{8}-[a-z\d]{4}-[a-z\d]{4}-[a-z\d]{4}-[a-z\d]{12}$/i.test(t)),
    );
    mockChunkPushNotifications.mockImplementation((messages: unknown[]) => [
      messages,
    ]);
    mockChunkPushNotificationReceiptIds.mockImplementation((ids: unknown[]) => [
      ids,
    ]);

    provider = new ExpoPushProvider();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('successful delivery', () => {
    it('counts accepted tickets and emits a clean record at log level', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
        { status: 'ok', id: 'r-2' },
      ]);

      const [row] = await rowsWritten(() =>
        provider.sendToUser(to(VALID_A, VALID_B), {
          title: 'Hi',
          body: 'There',
          priority: 'URGENT',
          category: 'announcements',
        }),
      );

      expect(recordFrom(logSpy)).toMatchObject({
        event: 'push_delivery',
        priority: 'URGENT',
        category: 'announcements',
        attempted: 2,
        accepted: 2,
        invalidTokens: 0,
        ticketErrors: 0,
        providerErrors: 0,
        failures: 0,
        failureRate: 0,
        errorCodes: {},
      });
      expect(row.name).toBe('push-delivery');
      expect(JSON.parse(row.facts!)).toEqual({
        priority: 'URGENT',
        category: 'announcements',
        attempted: 2,
        accepted: 2,
        invalid_tokens: 0,
        ticket_errors: 0,
        provider_errors: 0,
      });
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('defaults priority and category when the payload omits them', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
      ]);

      await provider.sendToUser(to(VALID_A), { title: 'Hi', body: 'There' });

      expect(recordFrom(logSpy)).toMatchObject({
        priority: 'NORMAL',
        category: 'default',
      });
    });

    it('sends threadId as the iOS stack, and leaves it off when unset', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
      ]);

      await provider.sendToUser(to(VALID_A), {
        title: 'Hi',
        body: 'There',
        threadId: 'chat:channel-1',
      });
      await provider.sendToUser(to(VALID_A), { title: 'Hi', body: 'There' });

      const [[stacked], [plain]] = mockSendPushNotificationsAsync.mock
        .calls as [Record<string, unknown>[]][];
      expect(stacked[0]).toMatchObject({ threadId: 'chat:channel-1' });
      expect(plain[0]).not.toHaveProperty('threadId');
    });

    it('sends categoryId for the action buttons, and leaves it off when unset (#4686)', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
      ]);

      await provider.sendToUser(to(VALID_A), {
        title: 'Hi',
        body: 'There',
        categoryId: 'event-excuse',
      });
      await provider.sendToUser(to(VALID_A), { title: 'Hi', body: 'There' });

      const [[actionable], [plain]] = mockSendPushNotificationsAsync.mock
        .calls as [Record<string, unknown>[]][];
      expect(actionable[0]).toMatchObject({ categoryId: 'event-excuse' });
      expect(plain[0]).not.toHaveProperty('categoryId');
    });

    it('sends who a chat push is from so the phone draws their photo (#6024)', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
      ]);
      const communication = {
        senderId: 'u-sam',
        senderName: 'Sam Rivera',
        senderImageUrl: 'https://storage.example/signed/sam.jpg',
        groupName: '#general',
      };

      await provider.sendToUser(to(VALID_A), {
        title: 'Sam Rivera in #general',
        body: 'hi',
        data: { target: { screen: 'chat', channelId: 'ch-1' } },
        communication,
      });
      await provider.sendToUser(to(VALID_A), {
        title: 'Sam Rivera',
        body: 'hi',
        communication: { senderId: 'u-sam', senderName: 'Sam Rivera' },
      });
      await provider.sendToUser(to(VALID_A), { title: 'Hi', body: 'There' });

      const [[withPhoto], [noPhoto], [plain]] = mockSendPushNotificationsAsync
        .mock.calls as [Record<string, unknown>[]][];
      // The iOS extension reads `data.communication`. No image goes to
      // Android, where Firebase would draw it as a big picture (#6035).
      expect(withPhoto[0]).toMatchObject({
        mutableContent: true,
        data: {
          target: { screen: 'chat', channelId: 'ch-1' },
          communication,
        },
      });
      expect(withPhoto[0]).not.toHaveProperty('richContent');
      expect(noPhoto[0]).toMatchObject({ mutableContent: true });
      for (const key of ['mutableContent', 'richContent']) {
        expect(plain[0]).not.toHaveProperty(key);
      }
      expect(plain[0].data).toBeUndefined();
    });

    describe('a phone that draws chat pushes itself (#6035)', () => {
      const communication = {
        senderId: 'u-sam',
        senderName: 'Sam Rivera',
        senderImageUrl: 'https://storage.example/signed/sam.jpg',
        groupName: '#general',
      };
      const chatPush = {
        title: 'Sam Rivera in #general',
        body: 'see you at 8',
        data: { target: { screen: 'chat', channelId: 'ch-1' } },
        threadId: 'chat:ch-1',
        category: 'chat',
        communication,
      };
      const sentMessages = (): Record<string, unknown>[] =>
        (
          mockSendPushNotificationsAsync.mock.calls as [
            Record<string, unknown>[],
          ][]
        ).flatMap(([chunk]) => chunk);

      beforeEach(() => {
        mockSendPushNotificationsAsync.mockResolvedValue([
          { status: 'ok', id: 'r-1' },
          { status: 'ok', id: 'r-2' },
        ]);
      });

      it('gets a chat push as data-only, its text in data.alert, at high priority', async () => {
        await provider.sendToUser(
          [
            { token: VALID_A, drawsChatPushes: true },
            { token: VALID_B, drawsChatPushes: false },
          ],
          chatPush,
        );

        const [drawn, standard] = sentMessages();
        expect(drawn).toEqual({
          to: VALID_A,
          data: {
            target: { screen: 'chat', channelId: 'ch-1' },
            communication,
            alert: { title: 'Sam Rivera in #general', body: 'see you at 8' },
          },
          priority: 'high',
        });
        // Any of these would make Expo send an FCM notification message,
        // which Firebase draws itself and the app's code never sees.
        for (const key of ['title', 'body', 'subtitle', 'channelId', 'sound']) {
          expect(drawn).not.toHaveProperty(key);
        }
        // The other device in the same send keeps today's message.
        expect(standard).toMatchObject({
          to: VALID_B,
          title: 'Sam Rivera in #general',
          body: 'see you at 8',
          mutableContent: true,
          threadId: 'chat:ch-1',
        });
        expect(standard.data).not.toHaveProperty('alert');
      });

      it('fills blank copy in data.alert the same way', async () => {
        await provider.sendToUser([{ token: VALID_A, drawsChatPushes: true }], {
          ...chatPush,
          body: '  ',
        });
        expect(sentMessages()[0].data).toMatchObject({
          alert: { title: 'Sam Rivera in #general', body: 'New message' },
        });
      });

      it('keeps a quiet-hours push quiet and at normal priority', async () => {
        await provider.sendToUser([{ token: VALID_A, drawsChatPushes: true }], {
          ...chatPush,
          priority: 'SILENT',
        });
        expect(sentMessages()[0]).toMatchObject({
          priority: 'normal',
          data: { alert: { silent: true } },
        });
      });

      it('gets every push that is not a chat push as today', async () => {
        await provider.sendToUser([{ token: VALID_A, drawsChatPushes: true }], {
          title: 'Chapter meeting',
          body: 'Tonight at 8',
          category: 'events',
        });
        expect(sentMessages()[0]).toMatchObject({
          title: 'Chapter meeting',
          body: 'Tonight at 8',
        });
      });
    });
  });

  // #3846: a push with no text tells the reader nothing on a lock screen.
  // Nothing goes to Expo without a title and a body, whichever sender built it.
  describe('push copy', () => {
    const sentMessages = (): Record<string, unknown>[] =>
      (
        mockSendPushNotificationsAsync.mock.calls as [
          Record<string, unknown>[],
        ][]
      ).flatMap(([chunk]) => chunk);

    beforeEach(() => {
      mockSendPushNotificationsAsync.mockImplementation((chunk: unknown[]) =>
        Promise.resolve(chunk.map(() => ({ status: 'ok', id: 'r' }))),
      );
    });

    it.each([
      ['an empty body', { title: 'Sam Rivera', body: '' }],
      ['a whitespace body', { title: 'Sam Rivera', body: '  \n' }],
      ['an empty title', { title: '', body: 'hello' }],
      ['neither', { title: '', body: '' }],
      [
        'missing fields',
        { title: undefined, body: undefined } as unknown as {
          title: string;
          body: string;
        },
      ],
    ])('never sends %s, and reports it', async (_label, copy) => {
      await provider.sendToUser(to(VALID_A), { ...copy, category: 'chat' });

      const [message] = sentMessages();
      expect(String(message.title).trim()).not.toBe('');
      expect(String(message.body).trim()).not.toBe('');
      expect(captureMessage).toHaveBeenCalledTimes(1);
    });

    it('names the kind of thing when it has to fill the body', async () => {
      await provider.sendToUser(to(VALID_A), {
        title: 'Chapter',
        body: '',
        category: 'events',
      });
      expect(sentMessages()[0]).toMatchObject({
        title: 'Chapter',
        body: 'Event update',
      });
    });

    it('reports which halves were blank, per category', async () => {
      await provider.sendToUser(to(VALID_A), {
        title: '',
        body: '',
        category: 'chat',
      });
      await provider.sendToUser(to(VALID_A), {
        title: 'Chapter',
        body: '',
        category: 'events',
      });

      // One Sentry report each: a frequent blank sender in one category must
      // not use up the throttle slot another category's blank needs.
      expect(captureMessage).toHaveBeenCalledTimes(2);
      const lines = warnSpy.mock.calls.map((call) => String(call[0]));
      expect(lines).toEqual(
        expect.arrayContaining([
          expect.stringContaining('blank title-and-body (category chat)'),
          expect.stringContaining('blank body (category events)'),
        ]),
      );
    });

    it("sends a sender's own copy untouched and reports nothing", async () => {
      await provider.sendToUser(to(VALID_A), {
        title: 'Sam Rivera in #general',
        body: 'see you at 8',
        category: 'chat',
      });
      expect(sentMessages()[0]).toMatchObject({
        title: 'Sam Rivera in #general',
        body: 'see you at 8',
      });
      expect(captureMessage).not.toHaveBeenCalled();
      expect(captureException).not.toHaveBeenCalled();
    });
  });

  describe('ticket errors', () => {
    it('counts error tickets as failures and breaks them down by Expo error code', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
        {
          status: 'error',
          message: 'not a registered recipient',
          details: { error: 'DeviceNotRegistered' },
        },
      ]);

      await provider.sendToUser(to(VALID_A, VALID_B), {
        title: 'Hi',
        body: 'There',
        category: 'chat',
      });

      const record = recordFrom(warnSpy);
      expect(record).toMatchObject({
        attempted: 2,
        accepted: 1,
        ticketErrors: 1,
        failures: 1,
        failureRate: 0.5,
        errorCodes: { DeviceNotRegistered: 1 },
      });
      // The regression this issue exists to close: an error ticket must never
      // be counted as a send.
      expect(record.accepted).not.toBe(2);
    });

    it('buckets an error ticket with no details under "unknown"', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'error', message: 'something went wrong' },
      ]);

      await provider.sendToUser(to(VALID_A), { title: 'Hi', body: 'There' });

      expect(recordFrom(warnSpy)).toMatchObject({
        ticketErrors: 1,
        errorCodes: { unknown: 1 },
      });
    });

    it('returns the token behind a DeviceNotRegistered ticket for pruning', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
        {
          status: 'error',
          message: 'not a registered recipient',
          details: { error: 'DeviceNotRegistered' },
        },
      ]);

      const result = await provider.sendToUser(to(VALID_A, VALID_B), {
        title: 'Hi',
        body: 'There',
      });

      // Zipped by index against the chunk sendPushNotificationsAsync was
      // called with — VALID_B is the second message, matching the second
      // (error) ticket.
      expect(result.invalidTokens).toEqual([VALID_B]);
    });

    it('does not return a token for a non-DeviceNotRegistered error', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        {
          status: 'error',
          message: 'rate limited',
          details: { error: 'MessageRateExceeded' },
        },
      ]);

      const result = await provider.sendToUser(to(VALID_A), {
        title: 'Hi',
        body: 'There',
      });

      // A rate limit or bad-credentials error says nothing about whether this
      // specific token is still valid — pruning it would unregister a device
      // that never did anything wrong.
      expect(result.invalidTokens).toEqual([]);
    });

    it('does not return a token for InvalidCredentials, an app-level failure', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        {
          status: 'error',
          message: 'bad credentials',
          details: { error: 'InvalidCredentials' },
        },
      ]);

      const result = await provider.sendToUser(to(VALID_A), {
        title: 'Hi',
        body: 'There',
      });

      expect(result.invalidTokens).toEqual([]);
    });

    it('zips a DeviceNotRegistered ticket to its token across a chunk boundary', async () => {
      // Two chunks: [VALID_A, VALID_B], then [VALID_C]. The ticket-to-token
      // zip in `recordTickets` must stay local to each chunk's own tickets
      // array — a regression to a running/global index would misalign VALID_C
      // against an out-of-bounds slot in the second chunk instead of its own
      // (correctly zero-indexed) ticket.
      mockChunkPushNotifications.mockImplementation((messages: unknown[]) => [
        [messages[0], messages[1]],
        [messages[2]],
      ]);
      mockSendPushNotificationsAsync
        .mockResolvedValueOnce([
          { status: 'ok', id: 'r-1' },
          { status: 'ok', id: 'r-2' },
        ])
        .mockResolvedValueOnce([
          {
            status: 'error',
            message: 'not a registered recipient',
            details: { error: 'DeviceNotRegistered' },
          },
        ]);

      const result = await provider.sendToUser(to(VALID_A, VALID_B, VALID_C), {
        title: 'Hi',
        body: 'There',
      });

      expect(result.invalidTokens).toEqual([VALID_C]);
    });
  });

  describe('invalid tokens', () => {
    it('counts filtered tokens and still emits when none survive', async () => {
      await provider.sendToUser(to('garbage-token'), {
        title: 'Hi',
        body: 'There',
        category: 'events',
      });

      expect(mockSendPushNotificationsAsync).not.toHaveBeenCalled();
      expect(recordFrom(warnSpy)).toMatchObject({
        category: 'events',
        attempted: 1,
        accepted: 0,
        invalidTokens: 1,
        failures: 1,
        failureRate: 1,
      });
    });

    it('sends to the valid tokens while counting the invalid ones', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
      ]);

      await provider.sendToUser(to(VALID_A, 'garbage-token'), {
        title: 'Hi',
        body: 'There',
      });

      const sent = mockSendPushNotificationsAsync.mock.calls[0][0] as Array<{
        to: string;
      }>;
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe(VALID_A);

      expect(recordFrom(warnSpy)).toMatchObject({
        attempted: 2,
        accepted: 1,
        invalidTokens: 1,
        failures: 1,
        failureRate: 0.5,
      });
    });
  });

  describe('provider errors', () => {
    it('attributes every message in a throwing chunk to providerErrors', async () => {
      mockSendPushNotificationsAsync.mockRejectedValue(
        new TypeError('network unreachable'),
      );

      await provider.sendToUser(to(VALID_A, VALID_B), {
        title: 'Hi',
        body: 'There',
      });

      expect(recordFrom(warnSpy)).toMatchObject({
        attempted: 2,
        accepted: 0,
        providerErrors: 2,
        failures: 2,
        failureRate: 1,
        errorCodes: { 'provider:TypeError': 1 },
      });
    });

    it('reports a throwing chunk to Sentry once, at error, without the provider message', async () => {
      mockSendPushNotificationsAsync.mockRejectedValue(
        new Error(`${VALID_A} is not a registered push notification recipient`),
      );

      await expect(
        provider.sendToUser(to(VALID_A), { title: 'Hi', body: 'There' }),
      ).resolves.toEqual({ invalidTokens: [], accepted: [] });

      expect(captureException).not.toHaveBeenCalled();
      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith(
        'caught failure: expo-push-batch-lost',
        {
          level: 'error',
          tags: { error_name: 'Error', caught_at: 'expo-push-batch-lost' },
          fingerprint: ['caught-failure', 'expo-push-batch-lost'],
        },
      );
      expect(JSON.stringify(captureMessage.mock.calls)).not.toContain(
        'aaaaaaaaaaaaaaaaaaaaaa',
      );
    });

    it('keeps a chunk failure from suppressing a sibling chunk', async () => {
      mockChunkPushNotifications.mockImplementation((messages: unknown[]) => [
        [messages[0]],
        [messages[1]],
      ]);
      mockSendPushNotificationsAsync
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce([{ status: 'ok', id: 'r-2' }]);

      await provider.sendToUser(to(VALID_A, VALID_B), {
        title: 'Hi',
        body: 'There',
      });

      expect(recordFrom(warnSpy)).toMatchObject({
        attempted: 2,
        accepted: 1,
        providerErrors: 1,
        failures: 1,
      });
    });
  });

  describe('token safety', () => {
    it('never puts a token value in the delivery record', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
      ]);

      await provider.sendToUser(to(VALID_A), {
        title: 'Hi',
        body: 'There',
        data: { target: { screen: 'chat' } },
      });

      const line = logSpy.mock.calls[0][0] as string;
      expect(line).not.toContain(VALID_A);
      expect(line).not.toContain('aaaaaaaaaaaaaaaaaaaaaa');
    });

    it('redacts a token echoed back inside a provider error message', async () => {
      mockSendPushNotificationsAsync.mockRejectedValue(
        new Error(`${VALID_A} is not a registered push notification recipient`),
      );

      await provider.sendToUser(to(VALID_A), { title: 'Hi', body: 'There' });

      const logged = providerErrorLines(errorSpy);
      expect(logged).toContain('[REDACTED_PUSH_TOKEN]');
      expect(logged).not.toContain('aaaaaaaaaaaaaaaaaaaaaa');
    });

    it('redacts a bare UUID-form token, which has no bracketed shape to match', async () => {
      // `Expo.isExpoPushToken` accepts a bare UUID as a valid push token, so a
      // shape-only pattern would leak this class of token entirely.
      const uuidToken = '00000000-0000-4000-8000-000000000000';
      mockSendPushNotificationsAsync.mockRejectedValue(
        new Error(
          `"${uuidToken}" is not a registered push notification recipient`,
        ),
      );

      await provider.sendToUser(to(uuidToken), { title: 'Hi', body: 'There' });

      const logged = providerErrorLines(errorSpy);
      expect(logged).toContain('[REDACTED_PUSH_TOKEN]');
      expect(logged).not.toContain(uuidToken);
    });

    it('truncates a pathologically long provider error message', async () => {
      mockSendPushNotificationsAsync.mockRejectedValue(
        new Error('x'.repeat(5000)),
      );

      await provider.sendToUser(to(VALID_A), { title: 'Hi', body: 'There' });

      const logged = providerErrorLines(errorSpy);
      expect(logged).not.toBe('');
      expect(logged.length).toBeLessThan(300);
    });
  });

  describe('sendBatch', () => {
    function recordsFrom(spy: jest.SpyInstance): Record<string, unknown>[] {
      return spy.mock.calls
        .map((call) => String(call[0]))
        .filter((line) => line.startsWith('{"event":"push_delivery"'))
        .map((line) => JSON.parse(line) as Record<string, unknown>);
    }

    it('sends nothing on a staging whose chapter moved to production', async () => {
      const saved = { ...process.env };
      process.env = {
        ...saved,
        NODE_ENV: 'staging',
        SUPABASE_URL: 'https://hnoyzpidbmizhbqaiity.supabase.co',
        MOVED_TO_PRODUCTION: 'true',
      };
      try {
        await expect(
          provider.sendBatch([
            {
              targets: [
                { token: 'ExponentPushToken[moved-test]', deviceId: 'd1' },
              ] as never,
              payload: { title: 'Hi', body: 'There' },
            },
          ]),
        ).resolves.toEqual({ invalidTokens: [], accepted: [] });
        expect(mockSendPushNotificationsAsync).not.toHaveBeenCalled();
      } finally {
        process.env = saved;
      }
    });

    it('returns empty invalidTokens and emits nothing for an empty batch', async () => {
      await expect(provider.sendBatch([])).resolves.toEqual({
        invalidTokens: [],
        accepted: [],
      });
      expect(mockChunkPushNotifications).not.toHaveBeenCalled();
      expect(mockSendPushNotificationsAsync).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('sends at most ceil(T / 100) Expo HTTP calls across multiple recipients', async () => {
      // Simulate real Expo SDK 100-message chunking.
      mockChunkPushNotifications.mockImplementation((messages: unknown[]) => {
        const chunks: unknown[][] = [];
        for (let i = 0; i < messages.length; i += 100) {
          chunks.push(messages.slice(i, i + 100));
        }
        return chunks;
      });
      mockSendPushNotificationsAsync.mockImplementation((chunk: unknown[]) =>
        Promise.resolve(
          chunk.map((_, idx) => ({ status: 'ok', id: `r-${idx}` })),
        ),
      );

      // 150 recipients, 180 valid tokens total (first 30 have 2 devices).
      const entries = Array.from({ length: 150 }, (_, i) => {
        const targets: PushTarget[] = [
          {
            token: `ExponentPushToken[user-${i}-a]`,
            drawsChatPushes: false,
          },
        ];
        if (i < 30) {
          targets.push({
            token: `ExponentPushToken[user-${i}-b]`,
            drawsChatPushes: false,
          });
        }
        return {
          targets,
          payload: {
            title: 'Sam Rivera in #general',
            body: `Message for ${i}`,
            category: 'chat',
            priority: 'NORMAL' as const,
            data: { notificationId: `n-${i}`, chapterId: 'ch-1' },
          },
        };
      });

      const result = await provider.sendBatch(entries);

      expect(result.invalidTokens).toEqual([]);
      expect(mockChunkPushNotifications).toHaveBeenCalledTimes(1);
      expect(mockSendPushNotificationsAsync).toHaveBeenCalledTimes(2);
      expect(
        (mockSendPushNotificationsAsync.mock.calls[0][0] as unknown[]).length,
      ).toBe(100);
      expect(
        (mockSendPushNotificationsAsync.mock.calls[1][0] as unknown[]).length,
      ).toBe(80);
      expect(recordFrom(logSpy)).toMatchObject({
        category: 'chat',
        priority: 'NORMAL',
        attempted: 180,
        accepted: 180,
        failures: 0,
      });
    });

    it('preserves drawnChatMessage vs standardMessage, communication, threadId, categoryId, and per-recipient data', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
        { status: 'ok', id: 'r-2' },
        { status: 'ok', id: 'r-3' },
      ]);
      const communication = {
        senderId: 'u-sam',
        senderName: 'Sam Rivera',
        senderImageUrl: 'https://storage.example/signed/sam.jpg',
        groupName: '#general',
      };

      await provider.sendBatch([
        {
          targets: [
            { token: VALID_A, drawsChatPushes: true },
            { token: VALID_B, drawsChatPushes: false },
          ],
          payload: {
            title: 'Sam Rivera in #general',
            body: 'Hey @alex',
            category: 'chat',
            priority: 'NORMAL',
            threadId: 'chat:ch-1',
            communication,
            data: {
              notificationId: 'n-1',
              chapterId: 'chap-1',
              messageId: 'm-1',
              mentioned: true,
            },
          },
        },
        {
          targets: [{ token: VALID_C, drawsChatPushes: false }],
          payload: {
            title: 'Excuse request',
            body: 'Review excuse',
            category: 'events',
            priority: 'NORMAL',
            categoryId: 'event-excuse',
            data: { notificationId: 'n-2', chapterId: 'chap-1' },
          },
        },
      ]);

      const sent = mockSendPushNotificationsAsync.mock.calls[0][0] as Record<
        string,
        unknown
      >[];
      expect(sent).toHaveLength(3);
      expect(sent[0]).toEqual({
        to: VALID_A,
        data: {
          notificationId: 'n-1',
          chapterId: 'chap-1',
          messageId: 'm-1',
          mentioned: true,
          communication,
          alert: { title: 'Sam Rivera in #general', body: 'Hey @alex' },
        },
        priority: 'high',
      });
      expect(sent[1]).toMatchObject({
        to: VALID_B,
        title: 'Sam Rivera in #general',
        body: 'Hey @alex',
        threadId: 'chat:ch-1',
        mutableContent: true,
        data: {
          notificationId: 'n-1',
          chapterId: 'chap-1',
          messageId: 'm-1',
          mentioned: true,
          communication,
        },
      });
      expect(sent[2]).toMatchObject({
        to: VALID_C,
        title: 'Excuse request',
        body: 'Review excuse',
        categoryId: 'event-excuse',
        data: { notificationId: 'n-2', chapterId: 'chap-1' },
      });
    });

    it('returns DeviceNotRegistered tokens and emits push_delivery grouped by (category, priority)', async () => {
      mockChunkPushNotifications.mockImplementation((messages: unknown[]) => [
        [messages[0], messages[1]],
        [messages[2]],
      ]);
      mockSendPushNotificationsAsync
        .mockResolvedValueOnce([
          { status: 'ok', id: 'r-1' },
          {
            status: 'error',
            message: 'not registered',
            details: { error: 'DeviceNotRegistered' },
          },
        ])
        .mockResolvedValueOnce([
          {
            status: 'error',
            message: 'not registered',
            details: { error: 'DeviceNotRegistered' },
          },
        ]);

      const result = await provider.sendBatch([
        {
          targets: to(VALID_A, 'garbage-token'),
          payload: {
            title: 'Chat',
            body: 'Normal',
            category: 'chat',
            priority: 'NORMAL',
          },
        },
        {
          targets: to(VALID_B),
          payload: {
            title: 'Chat',
            body: 'Quiet',
            category: 'chat',
            priority: 'SILENT',
          },
        },
        {
          targets: to(VALID_C),
          payload: {
            title: 'Alert',
            body: 'Urgent',
            category: 'announcements',
            priority: 'URGENT',
          },
        },
      ]);

      expect(result.invalidTokens).toEqual([VALID_B, VALID_C]);

      const warnRecords = recordsFrom(warnSpy);
      expect(warnRecords).toHaveLength(3);
      expect(warnRecords).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            category: 'chat',
            priority: 'NORMAL',
            attempted: 2,
            accepted: 1,
            invalidTokens: 1,
            ticketErrors: 0,
          }),
          expect.objectContaining({
            category: 'chat',
            priority: 'SILENT',
            attempted: 1,
            accepted: 0,
            ticketErrors: 1,
            errorCodes: { DeviceNotRegistered: 1 },
          }),
          expect.objectContaining({
            category: 'announcements',
            priority: 'URGENT',
            attempted: 1,
            accepted: 0,
            ticketErrors: 1,
            errorCodes: { DeviceNotRegistered: 1 },
          }),
        ]),
      );
    });

    it('redacts tokens in provider error logs and attributes chunk failures per (category, priority)', async () => {
      const uuidToken = '00000000-0000-4000-8000-000000000000';
      mockSendPushNotificationsAsync.mockRejectedValue(
        new TypeError(`${uuidToken} and ${VALID_A} failed`),
      );

      await provider.sendBatch([
        {
          targets: to(uuidToken),
          payload: {
            title: 'Hi',
            body: 'One',
            category: 'chat',
            priority: 'NORMAL',
          },
        },
        {
          targets: to(VALID_A),
          payload: {
            title: 'Hi',
            body: 'Two',
            category: 'chat',
            priority: 'SILENT',
          },
        },
      ]);

      const logged = providerErrorLines(errorSpy);
      expect(logged).toContain('[REDACTED_PUSH_TOKEN]');
      expect(logged).not.toContain(uuidToken);
      expect(logged).not.toContain(VALID_A);

      const warnRecords = recordsFrom(warnSpy);
      expect(warnRecords).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            category: 'chat',
            priority: 'NORMAL',
            providerErrors: 1,
            errorCodes: { 'provider:TypeError': 1 },
          }),
          expect.objectContaining({
            category: 'chat',
            priority: 'SILENT',
            providerErrors: 1,
            errorCodes: { 'provider:TypeError': 1 },
          }),
        ]),
      );
    });
  });

  describe('Android channel (#7228)', () => {
    it('names the Chapter notifications channel on every standard message', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
      ]);
      await provider.sendToUser(to(VALID_A), {
        title: 'Task',
        body: 'Due tomorrow',
        category: 'tasks',
      });
      const [sent] = mockSendPushNotificationsAsync.mock.calls[0][0];
      expect(sent.channelId).toBe('default');
    });

    it('leaves a drawn chat message data-only, with no channel', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
      ]);
      await provider.sendToUser([{ token: VALID_A, drawsChatPushes: true }], {
        title: 'Sam',
        body: 'Hey',
        category: 'chat',
        communication: { senderId: 's-1', senderName: 'Sam' },
      });
      const [sent] = mockSendPushNotificationsAsync.mock.calls[0][0];
      expect(sent).not.toHaveProperty('channelId');
      expect(sent).not.toHaveProperty('title');
    });
  });

  describe('refusals reach Sentry (#8049)', () => {
    it('reports a refused ticket once per category and code, without a token', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        {
          status: 'error',
          message: `${VALID_A} too big`,
          details: { error: 'MessageTooBig' },
        },
        {
          status: 'error',
          message: `${VALID_B} too big`,
          details: { error: 'MessageTooBig' },
        },
        {
          status: 'error',
          message: `${VALID_C} is not a registered push notification recipient`,
          details: { error: 'DeviceNotRegistered' },
        },
      ]);

      await provider.sendToUser(to(VALID_A, VALID_B, VALID_C), {
        title: 'Task',
        body: 'Due',
        category: 'tasks',
      });

      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith(
        'caught failure: expo-push-ticket-error:message-too-big:tasks',
        expect.objectContaining({
          level: 'warning',
          tags: expect.objectContaining({
            category: 'tasks',
            code: 'MessageTooBig',
            stage: 'ticket',
          }),
        }),
      );
      const sentToSentry = JSON.stringify(captureMessage.mock.calls);
      expect(sentToSentry).not.toContain('aaaaaaaaaaaaaaaaaaaaaa');
      expect(sentToSentry).not.toContain('cccccccccccccccccccccc');
    });

    it('reports bad app credentials as an error', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        {
          status: 'error',
          message: 'bad FCM key',
          details: { error: 'InvalidCredentials' },
        },
      ]);
      await provider.sendToUser(to(VALID_A), {
        title: 'Task',
        body: 'Due',
        category: 'tasks',
      });
      expect(captureMessage).toHaveBeenCalledWith(
        'caught failure: expo-push-ticket-error:invalid-credentials:tasks',
        expect.objectContaining({ level: 'error' }),
      );
    });

    it('reports a bad APNs provider token as an error too', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        {
          status: 'error',
          message: 'bad APNs key',
          details: { error: 'InvalidProviderToken' },
        },
      ]);
      await provider.sendToUser(to(VALID_A), {
        title: 'Task',
        body: 'Due',
        category: 'tasks',
      });
      expect(captureMessage).toHaveBeenCalledWith(
        'caught failure: expo-push-ticket-error:invalid-provider-token:tasks',
        expect.objectContaining({ level: 'error' }),
      );
    });

    it('reports the same code in two categories as two reports', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        {
          status: 'error',
          message: 'too big',
          details: { error: 'MessageTooBig' },
        },
        {
          status: 'error',
          message: 'too big',
          details: { error: 'MessageTooBig' },
        },
      ]);
      await provider.sendBatch([
        {
          targets: to(VALID_A),
          payload: { title: 'Task', body: 'Due', category: 'tasks' },
        },
        {
          targets: to(VALID_B),
          payload: { title: 'Sam', body: 'Hi', category: 'chat' },
        },
      ]);
      expect(captureMessage.mock.calls.map((call) => call[0]).sort()).toEqual([
        'caught failure: expo-push-ticket-error:message-too-big:chat',
        'caught failure: expo-push-ticket-error:message-too-big:tasks',
      ]);
    });

    it('returns each accepted ticket with its token and category', async () => {
      mockSendPushNotificationsAsync.mockResolvedValue([
        { status: 'ok', id: 'r-1' },
        {
          status: 'error',
          message: 'gone',
          details: { error: 'DeviceNotRegistered' },
        },
      ]);
      const result = await provider.sendBatch([
        {
          targets: to(VALID_A, VALID_B),
          payload: { title: 'Task', body: 'Due', category: 'tasks' },
        },
      ]);
      expect(result.accepted).toEqual([
        { ticketId: 'r-1', token: VALID_A, category: 'tasks' },
      ]);
      expect(result.invalidTokens).toEqual([VALID_B]);
    });
  });

  describe('checkReceipts (#1517)', () => {
    const tickets = [
      { ticketId: 'r-ok', category: 'tasks' },
      { ticketId: 'r-gone', category: 'tasks' },
      { ticketId: 'r-big', category: 'tasks' },
      { ticketId: 'r-later', category: 'chat' },
    ];

    function receiptRecords(spy: jest.SpyInstance): Record<string, unknown>[] {
      return spy.mock.calls
        .map((call) => String(call[0]))
        .filter((line) => line.startsWith('{"event":"push_receipt"'))
        .map((line) => JSON.parse(line) as Record<string, unknown>);
    }

    it('reads ready receipts, prunes only DeviceNotRegistered, and reports the rest', async () => {
      mockGetPushNotificationReceiptsAsync.mockResolvedValue({
        'r-ok': { status: 'ok' },
        'r-gone': {
          status: 'error',
          message: 'gone',
          details: { error: 'DeviceNotRegistered' },
        },
        'r-big': {
          status: 'error',
          message: 'too big',
          details: { error: 'MessageTooBig' },
        },
      });

      let result!: Awaited<ReturnType<typeof provider.checkReceipts>>;
      const [row] = await rowsWritten(async () => {
        result = await provider.checkReceipts(tickets);
      });

      // `r-later` had no receipt yet: not read, asked for again next sweep.
      expect(result.read.sort()).toEqual(['r-big', 'r-gone', 'r-ok']);
      expect(result.dead).toEqual(['r-gone']);
      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith(
        'caught failure: expo-push-receipt-error:message-too-big:tasks',
        expect.objectContaining({
          level: 'warning',
          tags: expect.objectContaining({
            category: 'tasks',
            stage: 'receipt',
          }),
        }),
      );
      expect(receiptRecords(warnSpy)).toEqual([
        expect.objectContaining({
          event: 'push_receipt',
          category: 'tasks',
          checked: 3,
          ok: 1,
          errors: 2,
          errorCodes: { DeviceNotRegistered: 1, MessageTooBig: 1 },
        }),
      ]);
      expect(row.name).toBe('push-receipt');
      expect(JSON.parse(row.facts!)).toEqual({
        category: 'tasks',
        checked: 3,
        ok: 1,
        errors: 2,
      });
      const logged = JSON.stringify([
        ...warnSpy.mock.calls,
        ...logSpy.mock.calls,
        ...captureMessage.mock.calls,
      ]);
      expect(logged).not.toContain('bbbbbbbbbbbbbbbbbbbbbb');
    });

    it('reads nothing from a chunk whose fetch fails, and reports it', async () => {
      mockGetPushNotificationReceiptsAsync.mockRejectedValue(
        new Error('socket hang up'),
      );
      await expect(provider.checkReceipts(tickets)).resolves.toEqual({
        read: [],
        dead: [],
      });
      expect(captureMessage).toHaveBeenCalledWith(
        'caught failure: expo-push-receipt-fetch',
        expect.objectContaining({ level: 'warning' }),
      );
    });

    it('asks Expo for nothing when there are no tickets', async () => {
      await expect(provider.checkReceipts([])).resolves.toEqual({
        read: [],
        dead: [],
      });
      expect(mockGetPushNotificationReceiptsAsync).not.toHaveBeenCalled();
    });
  });

  describe('redactPushTokens', () => {
    it('redacts both bracketed Expo token spellings via the fallback pattern', () => {
      expect(
        redactPushTokens(
          'ExponentPushToken[abc] and ExpoPushToken[def] failed',
        ),
      ).toBe('ExponentPushToken[REDACTED] and ExpoPushToken[REDACTED] failed');
    });

    it('redacts supplied tokens by exact match regardless of shape', () => {
      const uuidToken = '00000000-0000-4000-8000-000000000000';
      expect(redactPushTokens(`${uuidToken} rejected`, [uuidToken])).toBe(
        '[REDACTED_PUSH_TOKEN] rejected',
      );
    });

    it('leaves unrelated text and ids alone', () => {
      expect(redactPushTokens('plain error')).toBe('plain error');
      // A UUID that is not one of our tokens is not blindly redacted — doing so
      // would destroy request ids in error messages.
      expect(
        redactPushTokens('request 11111111-1111-4111-8111-111111111111 failed'),
      ).toBe('request 11111111-1111-4111-8111-111111111111 failed');
    });
  });
});
