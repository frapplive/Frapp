import { Injectable, Logger } from '@nestjs/common';
import Expo, { ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';
import type {
  INotificationProvider,
  PushBatchEntry,
  PushPayload,
  PushTarget,
  SendToUserResult,
} from '#domain/adapters/notification.interface';
import { enqueueSanitizedLog } from '../analytics/posthog-runtime';
import { reportCaughtFailure } from '../observability/report-caught-failure';
import { toReportableError } from '../observability/reportable-error';

/**
 * Running tally for one `sendToUser` call. Every field is a *count* — no token
 * value, message title, or body ever enters the delivery record.
 */
interface DeliveryTally {
  attempted: number;
  invalidTokens: number;
  accepted: number;
  ticketErrors: number;
  providerErrors: number;
  errorCodes: Record<string, number>;
}

/**
 * Fallback for a bracketed token we were not given — e.g. one echoed from a
 * batch we did not build. The exact-match pass below is the primary defence.
 */
const EXPO_TOKEN_PATTERN = /(Expo(?:nent)?PushToken\[)[^\]]*(\])/g;

const REDACTED = '[REDACTED_PUSH_TOKEN]';

/** Cap on a provider error message so one pathological error can't flood the log. */
const MAX_ERROR_MESSAGE_LENGTH = 200;

/**
 * Strip push tokens from a string before it reaches a log. Push tokens are
 * device credentials, and `spec/behavior/observability.md` forbids logging
 * token values; Expo echoes the offending token back in several of its error
 * messages (e.g. `"<token> is not a registered push notification recipient"`).
 *
 * Redacts by **exact match against the tokens actually in play** rather than by
 * shape. `Expo.isExpoPushToken` accepts a bare UUID as well as the
 * `ExponentPushToken[…]` / `ExpoPushToken[…]` forms, so a shape-only pattern
 * would miss a whole class of real tokens — and pattern-matching every UUID
 * would instead redact unrelated ids. The pattern remains as a fallback for
 * bracketed tokens outside the supplied set.
 */
export function redactPushTokens(
  value: string,
  tokens: readonly string[] = [],
): string {
  // split/join, not RegExp — a token contains `[` and `]`, which would need
  // escaping to be used as a pattern.
  const exact = tokens.reduce(
    (acc, token) => (token ? acc.split(token).join(REDACTED) : acc),
    value,
  );
  return exact.replace(EXPO_TOKEN_PATTERN, '$1REDACTED$2');
}

/**
 * Body a push falls back to, by category, when its sender built none. Each
 * still says what kind of thing happened, which a bare "Notification" does not.
 */
const FALLBACK_BODY_BY_CATEGORY: Record<string, string> = {
  chat: 'New message',
  announcements: 'New announcement',
  events: 'Event update',
  tasks: 'Task update',
  points: 'Points update',
  billing: 'Billing update',
  service: 'Service hours update',
  members: 'New member',
  admin: 'Chapter update',
};

const FALLBACK_TITLE = 'Frapp';
const FALLBACK_BODY = 'Open Frapp to see what happened';

/**
 * The title and body a push goes out with: the caller's own, or a fallback
 * when either is blank (#3846). A push with no text says nothing on a lock
 * screen (`spec/behavior/notifications.md` § What a push says).
 *
 * The fallback is a last line of defence, not the copy: every sender builds
 * its own title and body, and `blank` names the halves it had to fill so the
 * provider can report the sender that did not.
 */
function completePushCopy(payload: PushPayload): {
  title: string;
  body: string;
  blank: 'title' | 'body' | 'title-and-body' | null;
} {
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  return {
    title: title || FALLBACK_TITLE,
    body:
      body ||
      FALLBACK_BODY_BY_CATEGORY[payload.category ?? ''] ||
      FALLBACK_BODY,
    blank:
      !title && !body
        ? 'title-and-body'
        : !title
          ? 'title'
          : !body
            ? 'body'
            : null,
  };
}

/**
 * The push's data, with who it is from under `communication` when it is a
 * chat message from a person (#6024). The iOS Notification Service Extension
 * reads it from there (Expo hands `data` to iOS as the payload's `body`).
 * Push-only: the in-app row never stores it.
 */
function communicationData(
  payload: PushPayload,
): Record<string, unknown> | undefined {
  if (!payload.communication) return payload.data;
  return { ...payload.data, communication: payload.communication };
}

/**
 * What makes an iPhone fetch the sender's photo (#6024): `mutableContent`
 * wakes the app's Notification Service Extension, which turns the push into a
 * communication notification; a build without one shows the push unchanged.
 *
 * No `richContent.image` for Android: Expo sends it as an FCM notification
 * message, which a backgrounded app has Firebase draw as a full-width picture
 * that cuts the message text. Android's version is {@link drawnChatMessage}.
 */
function communicationDelivery(
  payload: PushPayload,
): Pick<ExpoPushMessage, 'mutableContent'> {
  return payload.communication ? { mutableContent: true } : {};
}

/**
 * Today's message: the one every iPhone, and every Android build that doesn't
 * draw chat pushes itself, gets.
 */
function standardMessage(
  token: string,
  payload: PushPayload,
  copy: { title: string; body: string },
): ExpoPushMessage {
  return {
    to: token,
    title: copy.title,
    body: copy.body,
    data: communicationData(payload),
    ...communicationDelivery(payload),
    ...(payload.threadId ? { threadId: payload.threadId } : {}),
    ...(payload.categoryId ? { categoryId: payload.categoryId } : {}),
    sound: payload.priority === 'SILENT' ? undefined : 'default',
    priority:
      payload.priority === 'URGENT'
        ? 'high'
        : payload.priority === 'SILENT'
          ? 'normal'
          : 'default',
  };
}

/**
 * A chat push for a phone whose build draws chat pushes itself (#6035): an
 * Android build with the app's own notification receiver
 * (`apps/mobile/modules/chat-push`), which shows it as a message from the
 * sender with their photo.
 *
 * It has to reach that code, so it is data-only. Expo sends a message with a
 * `title`, `body`, `subtitle`, `icon` or `channelId` as an FCM notification
 * message, which Firebase draws by itself while the app is in the background
 * (https://docs.expo.dev/push-notifications/what-you-need-to-know/). So the
 * text goes in `data.alert`, beside `data.communication`, and the phone puts
 * the push on its own channel. `threadId`, `categoryId`, `sound` and
 * `mutableContent` stay off: chat pushes carry no action buttons, and the
 * rest are iOS fields.
 *
 * Android holds back a normal-priority data message while the phone dozes,
 * so each goes at high priority, except a `SILENT` one (quiet hours), which
 * today's message also sends at normal priority and which the phone posts
 * without a sound (`alert.silent`).
 */
function drawnChatMessage(
  token: string,
  payload: PushPayload,
  copy: { title: string; body: string },
): ExpoPushMessage {
  const silent = payload.priority === 'SILENT';
  return {
    to: token,
    data: {
      ...communicationData(payload),
      alert: {
        title: copy.title,
        body: copy.body,
        ...(silent ? { silent: true } : {}),
      },
    },
    priority: silent ? 'normal' : 'high',
  };
}

/** A category as a caught-failure site segment (lowercase, hyphenated). */
function siteSafe(category: string): string {
  return (
    category
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'default'
  );
}

@Injectable()
export class ExpoPushProvider implements INotificationProvider {
  private readonly expo = new Expo();
  private readonly logger = new Logger(ExpoPushProvider.name);

  async sendToUser(
    targets: PushTarget[],
    payload: PushPayload,
  ): Promise<SendToUserResult> {
    return this.sendBatch([{ targets, payload }]);
  }

  async sendBatch(
    entries: readonly PushBatchEntry[],
  ): Promise<SendToUserResult> {
    if (entries.length === 0) return { invalidTokens: [] };

    const tallies = new Map<
      string,
      {
        category: string;
        priority: NonNullable<PushPayload['priority']>;
        tally: DeliveryTally;
      }
    >();
    const tallyFor = (
      category: string,
      priority: NonNullable<PushPayload['priority']>,
    ): DeliveryTally => {
      const key = `${category}\0${priority}`;
      let group = tallies.get(key);
      if (!group) {
        group = {
          category,
          priority,
          tally: {
            attempted: 0,
            invalidTokens: 0,
            accepted: 0,
            ticketErrors: 0,
            providerErrors: 0,
            errorCodes: {},
          },
        };
        tallies.set(key, group);
      }
      return group.tally;
    };

    const messages: ExpoPushMessage[] = [];
    const tallyByMessage = new Map<ExpoPushMessage, DeliveryTally>();
    const reportedBlanks = new Set<string>();

    for (const entry of entries) {
      const category = entry.payload.category ?? 'default';
      const priority = entry.payload.priority ?? 'NORMAL';
      const tally = tallyFor(category, priority);

      const validTargets = entry.targets.filter((target) =>
        Expo.isExpoPushToken(target.token),
      );
      tally.attempted += entry.targets.length;
      tally.invalidTokens += entry.targets.length - validTargets.length;

      if (validTargets.length === 0) continue;

      const copy = completePushCopy(entry.payload);
      if (copy.blank) {
        const blankKey = `${category}\0${copy.blank}`;
        if (!reportedBlanks.has(blankKey)) {
          reportedBlanks.add(blankKey);
          // Category and which half was blank only: never the text itself, which
          // may be a member's message. The category is in the site, so each
          // sender's blanks are their own Sentry issue and throttle slot.
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: `expo-push-blank-copy:${siteSafe(category)}`,
            message: `push sent with a blank ${copy.blank} (category ${category}); filled with a fallback`,
            tags: { category, blank: copy.blank },
          });
        }
      }

      for (const { token, drawsChatPushes } of validTargets) {
        const message =
          drawsChatPushes && entry.payload.communication
            ? drawnChatMessage(token, entry.payload, copy)
            : standardMessage(token, entry.payload, copy);
        messages.push(message);
        tallyByMessage.set(message, tally);
      }
    }

    // Populated by `recordTickets` below. A plain array pushed to from inside
    // `Promise.allSettled`'s callbacks is safe here — JS has no thread
    // preemption mid-synchronous-block, so two chunks' `push` calls can never
    // interleave even though the chunks run concurrently.
    const invalidTokens: string[] = [];

    if (messages.length > 0) {
      const chunks = this.expo.chunkPushNotifications(messages);

      await Promise.allSettled(
        chunks.map(async (chunk) => {
          try {
            const tickets = await this.expo.sendPushNotificationsAsync(chunk);
            this.recordTickets(tickets, chunk, tallyByMessage, invalidTokens);
          } catch (error) {
            // The whole chunk is unaccounted for: Expo never returned per-message
            // tickets, so every message in it counts as a provider failure. The
            // SDK guarantees this is the only way a message goes unaccounted —
            // it throws when the ticket count doesn't match the messages sent.
            const affectedTallies = new Set<DeliveryTally>();
            const chunkTokens: string[] = [];
            for (const message of chunk) {
              const tally = tallyByMessage.get(message);
              if (tally) {
                tally.providerErrors += 1;
                affectedTallies.add(tally);
              }
              if (typeof message.to === 'string') {
                chunkTokens.push(message.to);
              }
            }
            this.recordProviderError(error, affectedTallies, chunkTokens);
          }
        }),
      );
    }

    for (const { category, priority, tally } of tallies.values()) {
      this.emit(tally, { category, priority });
    }
    return { invalidTokens };
  }

  /**
   * Classify per-message tickets. `sendPushNotificationsAsync` returns
   * *tickets*, not receipts: a `status: 'error'` ticket means Expo rejected
   * that message outright (`DeviceNotRegistered`, `MessageTooBig`,
   * `MessageRateExceeded`, …). Counting tickets as sends — which is what the
   * previous `Sent ${receipts.length}` line did — reports a total outage as a
   * complete success.
   *
   * `chunkMessages` is the same chunk `sendPushNotificationsAsync` was called
   * with — the SDK guarantees "the nth ticket is for the nth message", so
   * zipping by index is the documented way to recover which token a ticket
   * belongs to (Expo hands back no other correlation).
   *
   * Only `DeviceNotRegistered` feeds `invalidTokens`. It is the one error code
   * that says the *token* is permanently dead — every other code (rate limit,
   * oversized message, bad app credentials, Expo's own outage) is transient or
   * describes something other than this token, and deleting a token on one of
   * those would silently unregister a device that is still perfectly valid.
   */
  private recordTickets(
    tickets: ExpoPushTicket[],
    chunkMessages: readonly ExpoPushMessage[],
    tallyByMessage: ReadonlyMap<ExpoPushMessage, DeliveryTally>,
    invalidTokens: string[],
  ): void {
    tickets.forEach((ticket, index) => {
      const message = chunkMessages[index];
      const tally = message ? tallyByMessage.get(message) : undefined;
      if (ticket.status === 'ok') {
        if (tally) tally.accepted += 1;
        return;
      }
      const code = ticket.details?.error ?? 'unknown';
      if (tally) {
        tally.ticketErrors += 1;
        this.countCode(tally, code);
      }
      if (code === 'DeviceNotRegistered') {
        const token = message?.to;
        if (typeof token === 'string') {
          invalidTokens.push(token);
        }
      }
    });
  }

  /**
   * A transport-level throw (network, 5xx, malformed response). Recorded under
   * a `provider:` prefix so it stays distinguishable from Expo's own per-message
   * error codes while keeping the record flat.
   */
  private recordProviderError(
    error: unknown,
    tallies: ReadonlySet<DeliveryTally>,
    tokens: readonly string[],
  ): void {
    const name = error instanceof Error ? error.name : 'UnknownError';
    for (const tally of tallies) {
      this.countCode(tally, `provider:${name}`);
    }

    // Message only, never the error object: a stack would re-embed the raw
    // message (and any token in it), and during an outage every chunk fails at
    // once — exactly when log volume must stay bounded. The `provider:<name>`
    // code plus this line identify the failure class.
    const message = toReportableError(error).message;
    reportCaughtFailure(this.logger, {
      level: 'warning',
      site: 'expo-push-provider-error',
      message: `push_delivery provider error (${name}): ${redactPushTokens(
        message,
        tokens,
      ).slice(0, MAX_ERROR_MESSAGE_LENGTH)}`,
      tags: { error_name: name },
    });
  }

  private countCode(tally: DeliveryTally, code: string): void {
    tally.errorCodes[code] = (tally.errorCodes[code] ?? 0) + 1;
  }

  /**
   * Emit exactly one structured `push_delivery` record per `(category, priority)`
   * group, following the repo's structured-log convention (`LoggingInterceptor`
   * does the same `JSON.stringify` of a flat object). Failures go out at `warn`
   * so a level filter is a usable coarse alert signal on top of the field-level
   * rate.
   *
   * Canonical shape: `spec/behavior/observability.md` (#push-delivery).
   */
  private emit(
    tally: DeliveryTally,
    meta: { category?: string; priority?: PushPayload['priority'] },
  ): void {
    const failures =
      tally.invalidTokens + tally.ticketErrors + tally.providerErrors;

    const line = JSON.stringify({
      event: 'push_delivery',
      priority: meta.priority ?? 'NORMAL',
      category: meta.category ?? 'default',
      attempted: tally.attempted,
      accepted: tally.accepted,
      invalidTokens: tally.invalidTokens,
      ticketErrors: tally.ticketErrors,
      providerErrors: tally.providerErrors,
      failures,
      failureRate:
        tally.attempted === 0
          ? 0
          : Number((failures / tally.attempted).toFixed(4)),
      errorCodes: tally.errorCodes,
      timestamp: new Date().toISOString(),
    });

    if (failures > 0) {
      this.logger.warn(line);
    } else {
      this.logger.log(line);
    }

    enqueueSanitizedLog({
      body: 'push_delivery',
      severity: failures > 0 ? 'WARN' : 'INFO',
      attributes: {
        priority: meta.priority ?? 'NORMAL',
        category: meta.category ?? 'default',
        attempted: tally.attempted,
        accepted: tally.accepted,
        invalid_tokens: tally.invalidTokens,
        ticket_errors: tally.ticketErrors,
        provider_errors: tally.providerErrors,
        failures,
        failure_rate:
          tally.attempted === 0
            ? 0
            : Number((failures / tally.attempted).toFixed(4)),
      },
    });
  }
}
