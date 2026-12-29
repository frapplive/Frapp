/**
 * Per-recipient push rule chain (Chunk 05).
 *
 * Pure decision logic; the worker injects the data. Separating the chain
 * from Supabase makes the rules testable without spinning up the realtime
 * subscription.
 *
 * The default tier is applied only when the user has no stored preference for
 * the channel or its kind. `defaultLevelFor` below is the whole rule and its
 * precedence order — kind, then channel type, then the officer's stored
 * default, then the built-in one — so read it rather than a summary here.
 */

import {
  builtInChannelDefault,
  isAnnouncementChannel,
  isDirectChannel,
} from '@repo/validation';
import type {
  ChatNotificationLevel,
  ChatStoredLevel,
} from '#domain/entities/chat-notification-preference.entity';
import type { ChatNotificationPreferenceRow } from '#domain/repositories/chat-notification-preference.repository.interface';

/**
 * The parts of a `chat_channels` row the rules read. Structural, so both the
 * worker's cached row and the chat services' `ChatChannel` satisfy it unmapped.
 */
export interface PushRuleChannel {
  id: string;
  name: string;
  /** `PUBLIC` / `PRIVATE` / `ROLE_GATED` / `DM` / `GROUP_DM`. */
  type: string;
  is_read_only: boolean | null;
  /**
   * The officer-set default for this channel (#2771). `null` (or absent)
   * means no officer has chosen one, and the built-in default applies.
   */
  default_notification_level?: ChatNotificationLevel | null;
}

export interface PushDecisionInput {
  channel: PushRuleChannel;
  /** `chat_messages.kind` — `text`/`announcement`/`system_audit`/… */
  messageKind: string;
  /** Whether the recipient is currently in the channel's Realtime Presence map. */
  recipientIsPresent: boolean;
  /** `true` if the message mentions the recipient — drives the `mentions` level. */
  hasMention: boolean;
  /** Pref rows for the (user, chapter). Empty means "no preference set": Every message. */
  preferences: ChatNotificationPreferenceRow[];
  /**
   * Set when the row is a reply inside a message thread (#3785): the
   * recipient's follow state for that thread, `null` when they do not follow
   * it. Absent for a timeline message.
   */
  thread?: { followState: 'following' | 'muted' | null };
}

/** Where a member's effective level for a channel came from. */
export type ChatLevelSource =
  /** The member set this channel (or DM) themselves. */
  | 'channel'
  /** The member's per-kind override. */
  | 'kind'
  /** The member's chapter-wide chat level (#3840, #6372). */
  | 'chapter'
  /** Nobody chose: the officer's or the built-in channel default. */
  | 'default';

/**
 * Lift the user's effective level for this (channel, kind). Channel-scoped
 * rows beat kind-scoped rows beat the chapter-wide row beat defaults; the
 * table allows every arm so a user can mute a single channel without muting
 * the whole kind.
 *
 * **In a DM or group DM a kind row can make it louder, never quieter.** A kind
 * override is a chapter-wide way to tune channel traffic, and until #2771 DMs
 * were pushed by a separate path that never read it. Letting a `text` row of
 * `mentions` apply would silently stop every DM for a member who set it to
 * calm #general, so a kind row below the DM's default is ignored there and a
 * DM is muted from the DM itself. A kind row above it still counts, so a
 * `system_audit` opt-in keeps reaching system messages posted into DMs (the
 * invite-accept notice, a DM poll's expiry), as it did before.
 *
 * **The chapter-wide level** (#3840) speaks only for ordinary channels: it
 * never reaches a DM, a group DM or the announcements channel, which already
 * notify every message (the announcements channel at URGENT).
 *
 * - No chapter row, or a row of `all`, is "Every message" (#6372; the
 *   default for every member since 2026-12-02, Paul's pick on 11-30). It
 *   raises every ordinary channel on `mentions` to `all`, an officer's
 *   `mentions` default included, as a member's own choice outranks an
 *   officer's (#2771). A channel whose default is `off` stays off: an
 *   officer's mute (or `#chapter-audit`'s built-in one) and the kinds that are
 *   off by design (`OFF_BY_DESIGN_KINDS`), which are not chat a member
 *   reads. Before 2026-12-02 an explicit Every message raised
 *   an officer's `off` too; with it now everyone's default, that would page a
 *   whole chapter from every channel an officer muted.
 * - `default` ("Each channel's default") leaves each channel at its own
 *   default.
 * - `mentions` ("Mentions and DMs only") only ever lowers: it never raises a
 *   channel whose default is already quieter (an officer's `off`, the
 *   `system_audit` kind's `off`).
 */
export function resolveLevel(
  channel: PushRuleChannel,
  messageKind: string,
  preferences: ChatNotificationPreferenceRow[],
  now: number = Date.now(),
): ChatNotificationLevel {
  return resolveLevelWithSource(channel, messageKind, preferences, now).level;
}

/**
 * Whether a channel row's mute is still running at `now` (#7833). A time
 * that doesn't parse reads as not muted: a missed mute, the direction the
 * worker already accepts on a failed read.
 */
export function muteIsRunning(
  row: Pick<ChatNotificationPreferenceRow, 'muted_until'> | undefined,
  now: number = Date.now(),
): boolean {
  if (!row?.muted_until) return false;
  const until = Date.parse(row.muted_until);
  return Number.isFinite(until) && until > now;
}

/**
 * {@link resolveLevel}, plus which preference decided it.
 *
 * A channel row with a running mute (#7833) is `off`, whatever its level.
 * Once the mute ends its level speaks again, and a row that existed only for
 * the mute (`level = 'default'`) reads as no row: the channel follows the
 * member's setting, as it did before they muted it.
 */
export function resolveLevelWithSource(
  channel: PushRuleChannel,
  messageKind: string,
  preferences: ChatNotificationPreferenceRow[],
  now: number = Date.now(),
): { level: ChatNotificationLevel; source: ChatLevelSource } {
  const channelPref = preferences.find(
    (p) => p.scope === 'channel' && p.scope_id === channel.id,
  );
  if (channelPref && muteIsRunning(channelPref, now)) {
    return { level: 'off', source: 'channel' };
  }
  if (channelPref && channelPref.level !== 'default') {
    return { level: channelPref.level, source: 'channel' };
  }
  const kindRow = preferences.find(
    (p) => p.scope === 'kind' && p.scope_kind === messageKind,
  );
  const kindPref = kindRow && { level: asPushLevel(kindRow.level) };
  const fallback = defaultLevelFor(channel, messageKind);
  if (isDirectChannel(channel)) {
    return kindPref && LOUDNESS[kindPref.level] > LOUDNESS[fallback]
      ? { level: kindPref.level, source: 'kind' }
      : { level: fallback, source: 'default' };
  }
  if (kindPref) return { level: kindPref.level, source: 'kind' };
  // No chapter row is Every message (2026-12-02).
  const chapterLevel =
    preferences.find((p) => p.scope === 'chapter')?.level ?? 'all';
  if (chapterLevel !== 'default' && !isAnnouncementChannel(channel)) {
    const applies =
      chapterLevel === 'all'
        ? fallback !== 'off'
        : LOUDNESS[chapterLevel] < LOUDNESS[fallback];
    if (applies) return { level: chapterLevel, source: 'chapter' };
  }
  return { level: fallback, source: 'default' };
}

/**
 * A kind row's level. The table's CHECK allows `default` only on a chapter
 * row and on a channel row that holds a mute (read before this), so this
 * never meets one; were it to, `mentions` is the
 * built-in default for an ordinary channel, the safe reading.
 */
function asPushLevel(level: ChatStoredLevel): ChatNotificationLevel {
  return level === 'default' ? 'mentions' : level;
}

/**
 * The kinds that are `off` whatever the channel says. `defaultLevelFor` says
 * why each is off; a member's own kind row still opts in to `system_audit`.
 */
const OFF_BY_DESIGN_KINDS: ReadonlySet<string> = new Set([
  'system_audit',
  'imported',
  'ask_answer',
  'rush_signups',
]);

/** Those of them no preference and no mention turns on ({@link decidePush}). */
const NEVER_PUSHED_KINDS: ReadonlySet<string> = new Set([
  'imported',
  'ask_answer',
  'rush_signups',
]);

/** How much each level lets through, for comparing two of them. */
const LOUDNESS: Record<ChatNotificationLevel, number> = {
  off: 0,
  mentions: 1,
  all: 2,
};

/**
 * The level for a member who has set nothing for this channel or kind.
 *
 * Kind first, then the channel:
 *
 * 1. `system_audit`, `imported`, `ask_answer` and `rush_signups`
 *    (`OFF_BY_DESIGN_KINDS`) are `off` whatever the channel says. The
 *    owner's decision on #2771 left the first two as they were, so an
 *    officer's `all` on `#chapter-audit` does not start paging people with audit rows; `ask_answer` is #4713 and
 *    `rush_signups` #5985.
 * 2. A DM or group DM is `all`. Its messages are addressed to its members, as
 *    Discord's and every messenger's DMs are, and it has no officer to choose
 *    otherwise. Until #2771 this came from a second push path in the send
 *    that ignored the member's own mute; now a DM mute holds.
 * 3. The officer-set channel default, when one is stored.
 * 4. The built-in default (`builtInChannelDefault` in `@repo/validation`,
 *    shared with the web officer control that displays it): `all` for the
 *    announcements channel (PUBLIC and read-only, `isAnnouncementChannel`) and
 *    `#general`, `off` for `#chapter-audit`, `mentions` for the rest.
 */
export function defaultLevelFor(
  channel: PushRuleChannel,
  messageKind: string,
): ChatNotificationLevel {
  // `system_audit` is a default a member can opt out of with a kind row.
  // `imported` (archive history, not news), `ask_answer` (a Frapp
  // Intelligence answer posted to the channel, #4713) and `rush_signups` (the
  // day's sign-ups, #5985) are absolute: `decidePush` refuses all three
  // outright before any preference is consulted.
  // Their level is still stated here so anything reading a level directly
  // agrees with the decision the chain makes.
  if (OFF_BY_DESIGN_KINDS.has(messageKind)) return 'off';
  if (isDirectChannel(channel)) return 'all';
  if (channel.default_notification_level) {
    return channel.default_notification_level;
  }
  return builtInChannelDefault(channel);
}

export type PushOutcome =
  'send' | 'skip-level' | 'skip-presence' | 'skip-thread';

/**
 * Apply the full chain. Order matters: presence is the cheapest skip and the
 * one that protects users from notifications they don't need (they're
 * actively reading), except for an announcement, which presence never quiets
 * (see below). Level filtering follows.
 *
 * @mentions override a muted channel: an explicit (or default) `off` level is
 * bypassed when the recipient is mentioned (spec `behavior/notifications.md`,
 * "Per-Channel Mute"). The one exception is the `system_audit` kind — audit
 * messages never page anyone unless explicitly opted in, so a mention
 * does not lift their `off` default.
 *
 * `imported` is refused before any of that. It is checked FIRST, ahead of even
 * the presence skip, because it is the only rule here with no escape hatch: an
 * archived Discord message from 2019 must not page anybody, and the mention
 * override is exactly how it otherwise would. Imported bodies are historical
 * prose full of `@name` tokens, and a mention lifts a muted channel's `off`, so
 * a kind-level `off` alone would not hold. There is deliberately no preference
 * that turns this back on — "notify me about backfilled history" is not a
 * setting anyone wants, and `ChatPushWorkerService.handleMessage` already exits
 * before it gets here.
 *
 * A posted Frapp Intelligence answer (`ask_answer`, #4713) is refused the same way and
 * for a plainer reason: the member who asked chose to put it in the channel,
 * and nobody else asked for it (`spec/behavior/ai.md` § Posting an answer to the channel). A
 * name in the answer is not a mention; the row is written with none.
 *
 * The day's sign-ups card (`rush_signups`, #5985) is refused too: each
 * sign-up already pushes, by name, to the members it concerns, so the card's
 * own push would be a second one for the same news.
 */
export function decidePush(input: PushDecisionInput): PushOutcome {
  if (NEVER_PUSHED_KINDS.has(input.messageKind)) {
    return 'skip-level';
  }
  // Presence is published by the readers' own clients on a topic any reader
  // of the channel may publish to, so it can't prove who is reading. It still
  // quiets every other push, sparing active readers the noise,
  // but never an announcement: one forged entry per member would
  // otherwise silence the chapter's URGENT push, or what a council tells its
  // chapters' officers (an ordinary push, so `isAnnouncementChannel` is false).
  // Decided by the channel, as the worker's URGENT label is; a thread reply
  // under an announcement is not one (2026-11-17).
  const announcement =
    !input.thread &&
    (isAnnouncementChannel(input.channel) ||
      input.channel.type === 'COUNCIL_ANNOUNCEMENTS');
  if (input.recipientIsPresent && !announcement) return 'skip-presence';
  const level = resolveLevel(
    input.channel,
    input.messageKind,
    input.preferences,
  );
  if (input.hasMention && input.messageKind !== 'system_audit') return 'send';
  // A thread reply reaches only the thread's followers, and never more than
  // the channel's level allows (#3785, spec/behavior/chat/README.md § Message
  // threads). The mention above is the one exception, as it is for a muted
  // channel: a muted thread still hears an @mention.
  if (input.thread && input.thread.followState !== 'following') {
    return 'skip-thread';
  }
  if (level === 'off') return 'skip-level';
  if (level === 'mentions' && !input.hasMention) return 'skip-level';
  return 'send';
}
