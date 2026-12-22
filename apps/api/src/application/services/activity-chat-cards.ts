import type {
  ActivityCardReads,
  ChannelType,
  ChatChannelView,
  ChatMessage,
} from '#domain/entities/chat.entity';
import type { ActivityItemKind } from '#domain/entities/activity-item-read.entity';
import { isCardClosed } from '#domain/utils/card-closing';
import { formQuestions } from '#domain/utils/form-card-rules';
import {
  cardPollClosedEarly,
  cardVoteSelection,
  isPollClosed,
} from '#domain/utils/poll-vote-rules';
import type { CardPollPayload } from '#domain/utils/poll-vote-rules';
import {
  isHeadcountCard,
  signupClaimSlotIds,
} from '#domain/utils/signup-card-rules';
import type { ChatReads } from './activity-link.service';
import { maskBlockedMessages } from './chat-block-mask';
import type { MaskedChatMessage } from './chat-block-mask';

/**
 * Which chat cards (polls, sign-ups, headcounts, forms) wait on a member's
 * answer: the one rule Activity and Needs you both read. It works on reads
 * already made (chat's channel list, the block list, `activity_card_reads`),
 * so it holds no reads of its own.
 */

/**
 * How many of the chapter's newest cards of each kind (polls, sign-ups,
 * forms) are checked for "open and unanswered", and of the caller's own polls.
 */
export const CARD_SCAN_LIMIT = 100;

/**
 * A channel as the polls section reads it: chat's own list rows, which carry
 * what decides who reads each one, so the caller's polls can be counted
 * against it (#4792) without reading the channels again.
 */
export type PollChannel = ChatChannelView;

/** Chat's reads with the channels whole, as `getActivity` reads them. */
export type PollChatReads = Omit<ChatReads, 'channels'> & {
  channels: PollChannel[];
};

/**
 * How far along something the caller made is (#4792): how many have
 * answered, of how many can (`spec/behavior/activity.md` § Progress).
 * `total` is never 0 (a row with nobody to answer has no progress) and
 * `done` never passes it.
 */
export interface ActivityProgress {
  done: number;
  total: number;
}

/**
 * A poll card, as a pointer to its chat message plus what a list row shows.
 *
 * No tallies by option: a client draws chat's own poll card from the message itself,
 * which it reads the way chat does (so the same access rule and the same live
 * updates apply), and the card counts the votes.
 */
export interface ActivityPoll {
  message_id: string;
  channel_id: string;
  /** The channel's name; a direct message's is server-generated, so use `channel_type`. */
  channel_name: string;
  channel_type: ChannelType;
  sender_id: string | null;
  question: string;
  option_count: number;
  /** When voting stops; `null` for a card posted with no usable deadline, which stays open. */
  closes_at: string | null;
  /** Set when it was closed early, by its creator or a `channels:manage` holder. */
  closed_at: string | null;
  is_closed: boolean;
  has_voted: boolean;
  /**
   * In `made_by_you` only: how many of the members who can read its channel
   * have voted (#4792). `null` everywhere else, when nobody but the poster can
   * read it, and when the count could not be read.
   */
  progress: ActivityProgress | null;
  created_at: string;
  /**
   * Whether the caller hasn't opened it since it appeared
   * (`spec/behavior/activity.md` § Unread). Always false in `made_by_you`.
   */
  unread: boolean;
  /**
   * Until when the caller snoozed it, while the snooze lasts; `null` when it
   * isn't snoozed (`spec/behavior/activity.md` § Snooze). Always null in
   * `made_by_you`.
   */
  snoozed_until: string | null;
  /**
   * The poll's chat message, as `GET /v1/channels/{id}/messages` serves it,
   * so a client can hand it to chat's own poll card. Its votes are not in it:
   * a client reads `chat_message_actions` for the message the way chat does.
   */
  message: MaskedChatMessage;
}

/**
 * A sign-up sheet, headcount or form card waiting on the caller's answer
 * (#3926 step 4), as a pointer to its chat message plus what a list row
 * shows. The card itself is answered in chat, where it lives: a client opens
 * the message.
 */
export interface ActivityCard {
  /** `signup` for a sheet of slots, `headcount` for Going / Can't make it. */
  kind: 'signup' | 'headcount' | 'form';
  message_id: string;
  channel_id: string;
  /** The channel's name; a direct message's is server-generated, so use `channel_type`. */
  channel_name: string;
  channel_type: ChannelType;
  sender_id: string | null;
  title: string;
  /** A sheet's slots, or a form's questions; 2 for a headcount. */
  item_count: number;
  /** When it stops taking answers; `null` when it has no end time. */
  closes_at: string | null;
  created_at: string;
  /**
   * Whether the caller hasn't opened it since it appeared
   * (`spec/behavior/activity.md` § Unread).
   */
  unread: boolean;
  /**
   * Until when the caller snoozed it, while the snooze lasts; `null` when it
   * isn't snoozed (`spec/behavior/activity.md` § Snooze). Always null in
   * `made_by_you`.
   */
  snoozed_until: string | null;
}

interface PollCardFields {
  question: string;
  option_count: number;
  closes_at: string | null;
  closed_at: string | null;
}

/**
 * The fields of a poll card's payload this read uses, or `null` for one chat's
 * card cannot draw. The rule is the clients' (`readPollPayload` in
 * `@repo/chat-core/polls`): a question, and two options with an id and a
 * label. Nothing validates a card on send, so the row a member acts on is
 * decided the way the card they will see is.
 */
function readPollCard(message: ChatMessage): PollCardFields | null {
  const payload = message.payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  const card = payload as CardPollPayload & { question?: unknown };
  const options: unknown = card.options;
  if (typeof card.question !== 'string' || !Array.isArray(options)) {
    return null;
  }
  const usable = options.filter((option: unknown) => {
    if (!option || typeof option !== 'object') return false;
    const { id, label } = option as { id?: unknown; label?: unknown };
    return typeof id === 'string' && typeof label === 'string';
  }).length;
  if (usable < 2) return null;
  return {
    question: card.question,
    option_count: usable,
    // Only a deadline that parses: one that does not is no deadline, the way
    // `isPollClosed` reads it.
    closes_at:
      typeof card.closes_at === 'string' &&
      !Number.isNaN(new Date(card.closes_at).getTime())
        ? card.closes_at
        : null,
    closed_at:
      cardPollClosedEarly(card) && typeof card.closed_at === 'string'
        ? card.closed_at
        : null,
  };
}

/**
 * Closed early, or past its deadline by the rule the vote path applies
 * (`isPollClosed`): a card with no deadline, or one that does not parse,
 * stays open, as it does for a vote.
 */
function pollCardClosed(card: PollCardFields, now: Date): boolean {
  return card.closed_at !== null || isPollClosed(card.closes_at, now);
}

/** The Activity read kind a card's id is recorded under. */
export function cardReadKind(
  card: Pick<ActivityCard, 'kind'>,
): ActivityItemKind {
  return card.kind === 'form' ? 'form' : 'signup';
}

/**
 * The caller's votes, of those `activity_card_reads` read, on `messages`. A
 * vote row with no picks is a cleared vote, not a vote: a member who clears
 * every pick on a multi-choice card keeps the row with an empty list (#3793),
 * and the poll goes back to needing them.
 */
export function votesOn(
  votes: ActivityCardReads['votes'],
  messages: ChatMessage[],
): ActivityCardReads['votes'] {
  const ids = new Set(messages.map((message) => message.id));
  return votes.filter(
    (row) =>
      ids.has(row.message_id) &&
      cardVoteSelection(row.payload ?? undefined).length > 0,
  );
}

/**
 * Other members' poll cards the caller may see: in a channel chat lists for
 * them, not their own, and not from someone they blocked.
 */
export function othersPollsOf(
  recent: ChatMessage[],
  userId: string,
  channelById: Map<string, PollChannel>,
  blocked: Set<string>,
): ChatMessage[] {
  return recent.filter((message) => {
    if (!channelById.has(message.channel_id)) return false;
    if (message.sender_id === userId) return false;
    if (message.sender_id && blocked.has(message.sender_id)) return false;
    return readPollCard(message) !== null;
  });
}

/**
 * Poll cards as Activity rows, in their order: a card that doesn't parse, or
 * whose channel is not in `channelById`, is left out.
 */
export function pollRowsOf(
  messages: ChatMessage[],
  channelById: Map<string, PollChannel>,
  blocked: Set<string>,
  votedIds: Set<string>,
  now: Date,
): ActivityPoll[] {
  const rows: ActivityPoll[] = [];
  for (const message of messages) {
    const card = readPollCard(message);
    const channel = channelById.get(message.channel_id);
    if (!card || !channel) continue;
    rows.push({
      message_id: message.id,
      channel_id: message.channel_id,
      channel_name: channel.name,
      channel_type: channel.type,
      sender_id: message.sender_id,
      question: card.question,
      option_count: card.option_count,
      closes_at: card.closes_at,
      closed_at: card.closed_at,
      is_closed: pollCardClosed(card, now),
      has_voted: votedIds.has(message.id),
      // Set on the caller's open polls (`withPollProgress`).
      progress: null,
      created_at: message.created_at,
      unread: false,
      snoozed_until: null,
      // Through the mask every chat read uses, with the block list read by
      // the caller. A blocked author's poll never reaches here; the mask is
      // what gives the row chat's own shape (`sender_blocked` set).
      message: maskBlockedMessages([message], blocked)[0],
    });
  }
  return rows;
}

export function byNewest<T extends { created_at: string }>(a: T, b: T): number {
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
}

/** No end time sorts last, as the least pressing. */
function closesAtMs(row: { closes_at: string | null }): number {
  return row.closes_at ? Date.parse(row.closes_at) : Number.MAX_VALUE;
}

/** Soonest to close first, then newest; no end time last. */
export function byClosing<
  T extends { closes_at: string | null; created_at: string },
>(a: T, b: T): number {
  return closesAtMs(a) - closesAtMs(b) || byNewest(a, b);
}

/**
 * Other members' open polls the caller can read and hasn't voted on, soonest
 * to close first.
 */
export function unvotedPolls(
  userId: string,
  now: Date,
  { channels, blockedUserIds }: PollChatReads,
  cards: ActivityCardReads,
): ActivityPoll[] {
  const channelById = new Map(channels.map((channel) => [channel.id, channel]));
  const blocked = new Set(blockedUserIds);
  const others = othersPollsOf(cards.polls, userId, channelById, blocked);
  const voted = new Set(
    votesOn(cards.votes, others).map((row) => row.message_id),
  );
  return pollRowsOf(others, channelById, blocked, voted, now)
    .filter((row) => !row.is_closed && !row.has_voted)
    .sort(byClosing);
}

/**
 * Open sign-up sheets, headcounts and forms from other members that the
 * caller hasn't answered (#3926 step 4), read the way {@link unvotedPolls}
 * reads polls: the channel list is the access rule, a blocked member's card
 * is left out, and the caller's own cards are never listed (they have nothing
 * to answer on them).
 *
 * Answered means: a sign-up claim that holds a slot (a claim that gave up
 * every slot is a cleared answer, as a cleared vote is), either answer to
 * a headcount, or any saved form response. The form check reads only which
 * forms have a row of the caller's, never what they wrote.
 */
export function unansweredCards(
  userId: string,
  now: number,
  { channels, blockedUserIds }: ChatReads,
  cards: ActivityCardReads,
): {
  open: ActivityCard[];
  /** When the caller first answered each of the others, closed ones too. */
  answeredAt: string[];
} {
  const { signups, forms } = cards;
  const channelById = new Map(channels.map((channel) => [channel.id, channel]));
  const blocked = new Set(blockedUserIds);
  const fromOthers = (message: ChatMessage) =>
    channelById.has(message.channel_id) &&
    message.sender_id !== userId &&
    !(message.sender_id && blocked.has(message.sender_id));
  const waiting = (message: ChatMessage) =>
    fromOthers(message) && !isCardClosed(message.payload, now);

  const openSignups = signups.filter(waiting);
  const openForms = forms.filter(waiting);
  // Cards that have closed since, read only to count an answer the caller
  // gave this week.
  const closedSignups = signups.filter(
    (message) => fromOthers(message) && !waiting(message),
  );
  // Every member's claims, not only the caller's: a sheet whose every
  // slot is at its limit can't be signed up for, so it no longer waits on
  // anyone who doesn't hold a slot. Claims are channel-readable (the card
  // names each holder), so reading them all reveals nothing.
  // The function read every claim on every sign-up it scanned and every
  // answer on every form; only the cards kept here count.
  const idsOf = (messages: ChatMessage[]) =>
    new Set(messages.map((message) => message.id));
  const openIds = idsOf(openSignups);
  const closedIds = idsOf(closedSignups);
  const formIds = idsOf(forms.filter(fromOthers));
  const claims = cards.signup_claims.filter((row) =>
    openIds.has(row.message_id),
  );
  const closedClaims = cards.signup_claims.filter(
    (row) => row.user_id === userId && closedIds.has(row.message_id),
  );
  const answeredForms = cards.form_answers.filter((row) =>
    formIds.has(row.message_id),
  );
  const heldBySlot = new Map<string, number>();
  const answered = new Set<string>(answeredForms.map((row) => row.message_id));
  // By when the answer was first written, as a vote is counted.
  const answeredAt = [
    ...answeredForms,
    ...closedClaims.filter(
      (row) => (signupClaimSlotIds(row.payload) ?? []).length > 0,
    ),
  ].map((row) => row.created_at);
  for (const row of claims) {
    const slotIds = signupClaimSlotIds(row.payload) ?? [];
    if (slotIds.length === 0) continue;
    if (row.user_id === userId) {
      answered.add(row.message_id);
      answeredAt.push(row.created_at);
    }
    for (const slotId of slotIds) {
      const key = `${row.message_id}:${slotId}`;
      heldBySlot.set(key, (heldBySlot.get(key) ?? 0) + 1);
    }
  }
  // Full: every slot has a limit and has reached it. A headcount's slots
  // have none, so a headcount is never full.
  const isFull = (message: ChatMessage) => {
    const slots = (message.payload as { slots?: unknown } | null)?.slots;
    if (!Array.isArray(slots) || slots.length === 0) return false;
    return slots.every((slot: unknown) => {
      const { id, capacity } = (slot ?? {}) as {
        id?: unknown;
        capacity?: unknown;
      };
      return (
        typeof id === 'string' &&
        typeof capacity === 'number' &&
        (heldBySlot.get(`${message.id}:${id}`) ?? 0) >= capacity
      );
    });
  };

  const toRow = (
    message: ChatMessage,
    kind: ActivityCard['kind'],
    itemCount: number,
  ): ActivityCard | null => {
    const channel = channelById.get(message.channel_id);
    const payload = message.payload as {
      title?: unknown;
      closes_at?: unknown;
    } | null;
    const title =
      typeof payload?.title === 'string' ? payload.title.trim() : '';
    if (!channel || !title || itemCount === 0) return null;
    return {
      kind,
      message_id: message.id,
      channel_id: message.channel_id,
      channel_name: channel.name,
      channel_type: channel.type,
      sender_id: message.sender_id,
      title,
      item_count: itemCount,
      closes_at:
        typeof payload?.closes_at === 'string' &&
        !Number.isNaN(Date.parse(payload.closes_at))
          ? payload.closes_at
          : null,
      created_at: message.created_at,
      unread: false,
      snoozed_until: null,
    };
  };
  const slotCount = (message: ChatMessage) => {
    const slots = (message.payload as { slots?: unknown } | null)?.slots;
    return Array.isArray(slots) ? slots.length : 0;
  };
  const rows = [
    ...openSignups
      .filter((message) => !isFull(message))
      .map((message) =>
        toRow(
          message,
          isHeadcountCard(message.payload) ? 'headcount' : 'signup',
          slotCount(message),
        ),
      ),
    ...openForms.map((message) =>
      toRow(message, 'form', formQuestions(message.payload).length),
    ),
  ].filter(
    (row): row is ActivityCard => row !== null && !answered.has(row.message_id),
  );
  return {
    open: rows.sort(byClosing),
    answeredAt,
  };
}
