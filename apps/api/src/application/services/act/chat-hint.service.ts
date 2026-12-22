import { Injectable, Logger } from '@nestjs/common';
import {
  CHAT_HINT_MAX_AGE_MINUTES,
  TASK_PEOPLE_MAX,
  chatHintGate,
  chatHintNamesWhen,
  chatHintTodo,
  extractMentionTokens,
  isDirectChannel,
  taskWhoSuggestionFields,
  type TaskWho,
  type TaskWhoTarget,
} from '@repo/validation';
import { LanguageModelError } from '#domain/adapters/language-model.interface';
import type { AiSuggestion } from '#domain/entities/ai-suggestion.entity';
import type { ChatMessage } from '#domain/entities/chat.entity';
import type { Event } from '#domain/entities/event.entity';
import { isUniqueViolation } from '#domain/constants/postgres-error-codes';
import { localDateIn } from '#domain/utils/zoned-time';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { AiSuggestionService } from '../ai-suggestion.service';
import { longDate } from '../ask/ask.service';
import { plainName } from '../ask/agent/tools-chapter/chapter-tool-kit';
import { ChannelAccessService } from '../channel-access.service';
import { EventService } from '../event.service';
import { ActAudienceResolver, type AudienceOptions } from './act-audience';
import { ActPlanSchema, type ActPlan } from './act-prompt';
import type { ActDraft, ActTool } from './act-tool';
import { ActService, type ActMember, type ChatHintOffer } from './act.service';
import {
  CHAT_HINT_EVENT_NAMES_MAX,
  CHAT_HINT_NO_EVENT,
  CHAT_HINT_PROMPT_VERSION,
  chatHintKey,
  chatHintMessage,
  chatHintSystem,
  chatHintWeeklyKey,
  type ChatHintActions,
} from './chat-hint-prompt';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** How far from the proposed start an event counts as the same one. */
const SAME_TIME_WINDOW_MS = 2 * HOUR_MS;
/** How far back the chapter's event names are read for the model. */
const EVENT_NAMES_BACK_DAYS = 120;
/** And how far ahead. */
const EVENT_NAMES_AHEAD_DAYS = 60;
/** How many past meetings, a week apart, make a weekly habit (#6300). */
const WEEKLY_HABIT_MEETINGS = 3;
/** How far "a week apart" may drift: a DST change moves a UTC gap an hour. */
const WEEK_DRIFT_MS = 2 * HOUR_MS;
/** The last of those meetings is this recent, or the habit is over. */
const WEEKLY_HABIT_RECENT_DAYS = 28;
/** Message kinds a hint reads: a member's own words, plain or announced. */
const READ_KINDS = new Set<string | null | undefined>([
  undefined,
  null,
  'text',
  'announcement',
]);

/** An event already on the calendar, as the hint names it. */
export interface ChatHintEvent {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
}

export type ChatHintResult =
  | {
      status: 'proposed';
      suggestion: AiSuggestion;
      /**
       * The same meeting repeating weekly, when the chapter has met weekly
       * under its name with no series (#6300); else null.
       */
      weekly: AiSuggestion | null;
    }
  | { status: 'on_calendar'; event: ChatHintEvent }
  | { status: 'none' };

const NONE: ChatHintResult = { status: 'none' };

/**
 * Chat hints (#6296, `spec/behavior/ai.md` § Hints on your own message).
 *
 * A member sends a message that names a day or a time, or asks someone to
 * do something; their client, once
 * the send is confirmed, asks here whether Frapp has a hint for them. The
 * answer is for them alone, and nothing is made until they confirm:
 *
 * 1. **Their own message, just sent.** The caller wrote it, it is plain text
 *    in a channel they can read in this chapter and not a direct message, it
 *    was sent in the last few minutes, and it passes the shared gate. Anything
 *    else is "none", with no model call.
 * 2. **Read once.** A message already read returns what it made; one whose
 *    proposal was decided has no hint left.
 * 3. **Only what they could make by hand.** An event only for a member
 *    with `events:create` and a message that names a day or a time; a task
 *    only for one with `tasks:manage` and a message that asks someone to do
 *    something (#6301). Neither, and there is no model call
 *    (`ActService.chatHintOffer`).
 * 4. **One small call.** The message, the roles it mentions and the
 *    chapter's recent event names go to `chat.hint` through the gateway,
 *    which checks the chapter's Ask switch, the member's yes and the spend
 *    caps first. Its answer is Ask's plan, drafted by Ask's `create_event`.
 * 5. **The calendar first.** An event the member can see near that time
 *    whose name, or invited role, matches is "on the calendar"; nothing is
 *    proposed. So is one of the same name on the same day at another time
 *    (a series' meeting moved this week, #6300): the member opens it to
 *    move it.
 * 5a. **A weekly habit** (#6300). When the chapter has met under that name a
 *    week apart on that weekday, three times running and lately, with no
 *    series, a second card offers the same meeting repeating weekly.
 * 6. **A card only they can open,** keyed to the message, gone in a day.
 *    It is never posted into chat.
 * 7. **To-dos** (#6301). A message that asks someone to do something may be
 *    read as a task, offered only to a member who could make one by hand.
 *    Who it is for comes from the message's own mentions as the send
 *    resolved them, never from the reading.
 */
@Injectable()
export class ChatHintService {
  private readonly logger = new Logger(ChatHintService.name);

  constructor(
    private readonly channelAccess: ChannelAccessService,
    private readonly act: ActService,
    private readonly gateway: AiGatewayService,
    private readonly suggestions: AiSuggestionService,
    private readonly events: EventService,
    private readonly audience: ActAudienceResolver,
  ) {}

  async hint(
    member: ActMember & { messageId: string },
    now: Date = new Date(),
  ): Promise<ChatHintResult> {
    const message = await this.channelAccess.assertMessageAccess(
      member.messageId,
      member.chapterId,
      member.userId,
    );
    if (!this.isReadable(message, member.userId, now)) return NONE;

    // Never a direct message (#8576): the Privacy Policy says the AI doesn't
    // get them. Checked here, not in the apps, so every shipped build is held
    // to it.
    const channel = await this.channelAccess.assertChannelAccess(
      message.channel_id,
      member.chapterId,
      member.userId,
    );
    if (isDirectChannel(channel)) return NONE;

    const key = chatHintKey(message.id);
    const earlier = await this.earlierCard(member, key);
    if (earlier) return this.answerFrom(earlier, member, message.id);

    // Each action only for a message that passed the gate as one: a to-do
    // with no day or time is never read for an event, nor a meeting for a
    // task, so neither costs a call that can make nothing.
    const found = await this.act.chatHintOffer(member);
    const offer: ChatHintOffer | null = found && {
      ...found,
      event: chatHintNamesWhen(message.content) ? found.event : null,
      task: chatHintTodo(message.content) ? found.task : null,
    };
    if (!offer || (!offer.event && !offer.task)) return NONE;

    const options = await this.audience.options(member.chapterId, {
      groups: false,
    });
    const mentioned = mentionedAudience(message.content, options);
    const recent = await this.recentEvents(member, now);
    const eventNames = namesOf(recent);
    const read = await this.read(
      member,
      message.content,
      mentioned,
      eventNames,
      { event: offer.event !== null, task: offer.task !== null },
      now,
    );
    if (read?.action === 'create_task' && offer.task) {
      return this.taskHint(member, offer, offer.task, read, message, now);
    }
    if (read?.action !== 'create_event' || !offer.event) return NONE;
    const tool = offer.event;
    const plan = fromTheMessage(read, message.content);

    // Who the meeting is for. An event the chapter already holds under this
    // name is copied by the draft (its points, and whom it invited). A new
    // one, from a message that mentioned a role, invites that role, required
    // (optional for a member who may not make events required), and nobody
    // else.
    const known = new Set(eventNames.map(plainName));
    const isNew = !known.has(plainName(plan.title ?? ''));
    const drafted: ActPlan =
      isNew && mentioned.length > 0
        ? {
            ...plan,
            invite: {
              required: mentioned.map((entry) => entry.name),
              optional: [],
              not_invited: [],
              everyone_else: 'not_invited',
            },
          }
        : plan;
    const draft = await this.act.draftChatHint(
      member,
      offer,
      tool,
      drafted,
      now,
    );
    if (draft.status !== 'draft') return NONE;

    const start = readStart(draft.payload);
    if (!start) return NONE;
    const name = readName(draft.payload);
    const existing = await this.onCalendar(member, start, name, mentioned, now);
    if (existing) {
      return {
        status: 'on_calendar',
        event: {
          id: existing.id,
          name: existing.name,
          start_time: existing.start_time,
          end_time: existing.end_time,
        },
      };
    }

    let suggestion: AiSuggestion;
    try {
      const outcome = await this.act.proposeChatHint(tool, draft, member, key);
      if (outcome.status !== 'proposed') return NONE;
      suggestion = outcome.suggestion;
    } catch (error) {
      return this.lostRace(error, member, key, message.id);
    }

    // The repeat comes from the chapter's own records, never the reading:
    // a message that said one already has it on the first card.
    const weekly =
      !plan.repeats &&
      name !== null &&
      weeklyHabit(recent, name, start, member.timeZone, now)
        ? await this.weeklyOrNone(
            member,
            offer,
            tool,
            drafted,
            name,
            message.id,
            now,
          )
        : null;
    return { status: 'proposed', suggestion, weekly };
  }

  /**
   * A to-do (#6301): Ask's `create_task` drafts the reading's title and due
   * date, and who it is for is set from the message's mentions.
   */
  private async taskHint(
    member: ActMember,
    offer: ChatHintOffer,
    tool: ActTool,
    read: ActPlan,
    message: ChatMessage,
    now: Date,
  ): Promise<ChatHintResult> {
    const key = chatHintKey(message.id);
    const draft = await this.act.draftChatHint(
      member,
      offer,
      tool,
      taskFromTheMessage(read),
      now,
    );
    if (draft.status !== 'draft') return NONE;
    const who = taskWhoOf(
      message,
      member.userId,
      await this.audience.options(member.chapterId, { groups: true }),
    );
    // A task up for grabs needs a day (`act-tools.ts`, `spec/behavior/tasks.md` § Up for grabs).
    if (who?.kind === 'someone' && !readDueDate(draft.payload)) return NONE;
    const withWho: ActDraft = who
      ? {
          ...draft,
          payload: {
            ...draft.payload,
            ...taskWhoSuggestionFields(who),
          },
        }
      : draft;
    try {
      const outcome = await this.act.proposeChatHint(
        tool,
        withWho,
        member,
        key,
      );
      return outcome.status === 'proposed'
        ? { status: 'proposed', suggestion: outcome.suggestion, weekly: null }
        : NONE;
    } catch (error) {
      return this.lostRace(error, member, key, message.id);
    }
  }

  /** Two asks for one message at once: the second finds the first's card. */
  private async lostRace(
    error: unknown,
    member: ActMember,
    key: string,
    messageId: string,
  ): Promise<ChatHintResult> {
    if (!isUniqueViolation(error)) throw error;
    const first = await this.earlierCard(member, key);
    return first ? this.answerFrom(first, member, messageId) : NONE;
  }

  /** The card a reading of this message already made, of either kind. */
  private async earlierCard(
    member: ActMember,
    key: string,
  ): Promise<AiSuggestion | null> {
    return (
      (await this.suggestions.findRequestKeyed(
        member.chapterId,
        member.userId,
        'new_event',
        key,
      )) ??
      (await this.suggestions.findRequestKeyed(
        member.chapterId,
        member.userId,
        'task',
        key,
      ))
    );
  }

  /** What an earlier reading of this message left: its cards, if waiting. */
  private async answerFrom(
    first: AiSuggestion,
    member: ActMember,
    messageId: string,
  ): Promise<ChatHintResult> {
    if (first.status !== 'pending') return NONE;
    return {
      status: 'proposed',
      suggestion: first,
      weekly: await this.pendingWeekly(member, messageId),
    };
  }

  /**
   * The weekly card: the same plan drafted again with Ask's weekly repeat,
   * so it is what the event form's Weekly makes. Keyed apart from the first
   * card. One that comes out under another name is not offered.
   */
  private async proposeWeekly(
    member: ActMember,
    offer: ChatHintOffer,
    tool: ActTool,
    plan: ActPlan,
    name: string,
    messageId: string,
    now: Date,
  ): Promise<AiSuggestion | null> {
    const draft = await this.act.draftChatHint(
      member,
      offer,
      tool,
      { ...plan, repeats: 'weekly' },
      now,
    );
    if (draft.status !== 'draft' || readName(draft.payload) !== name) {
      return null;
    }
    try {
      const outcome = await this.act.proposeChatHint(
        tool,
        draft,
        member,
        chatHintWeeklyKey(messageId),
      );
      return outcome.status === 'proposed' ? outcome.suggestion : null;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return this.pendingWeekly(member, messageId);
    }
  }

  /**
   * The weekly card, or none when making it fails: the first card is saved
   * by then, and the member is owed that one under their message rather than
   * an error that leaves it waiting where nothing can open it.
   */
  private async weeklyOrNone(
    ...args: Parameters<ChatHintService['proposeWeekly']>
  ): Promise<AiSuggestion | null> {
    try {
      return await this.proposeWeekly(...args);
    } catch (error) {
      if (args[0].signal?.aborted) throw error;
      this.logger.warn(
        `Chat hint: the weekly card failed (${error instanceof Error ? error.name : 'unknown'})`,
      );
      return null;
    }
  }

  private async pendingWeekly(
    member: ActMember,
    messageId: string,
  ): Promise<AiSuggestion | null> {
    const weekly = await this.suggestions.findRequestKeyed(
      member.chapterId,
      member.userId,
      'new_event',
      chatHintWeeklyKey(messageId),
    );
    return weekly?.status === 'pending' ? weekly : null;
  }

  private isReadable(message: ChatMessage, userId: string, now: Date) {
    if (message.sender_id !== userId || message.is_deleted) return false;
    if (message.type !== 'TEXT' || !READ_KINDS.has(message.kind)) return false;
    if (message.forwarded_from || message.metadata?.gif) return false;
    const sent = Date.parse(message.created_at);
    if (
      !Number.isFinite(sent) ||
      now.getTime() - sent > CHAT_HINT_MAX_AGE_MINUTES * MINUTE_MS
    ) {
      return false;
    }
    return chatHintGate(message.content ?? '');
  }

  /** The events the member can see, from four months back to two ahead. */
  private recentEvents(member: ActMember, now: Date): Promise<Event[]> {
    return this.events.findByChapter(member.chapterId, member.userId, {
      endsAfter: new Date(
        now.getTime() - EVENT_NAMES_BACK_DAYS * DAY_MS,
      ).toISOString(),
      startsBefore: new Date(
        now.getTime() + EVENT_NAMES_AHEAD_DAYS * DAY_MS,
      ).toISOString(),
    });
  }

  /**
   * The one model call. A provider that fails, or a gateway that refuses
   * (the chapter's switch, the member's answer, a spend cap), is no hint:
   * the member sent a chat message and is owed nothing about AI.
   */
  private async read(
    member: ActMember,
    content: string,
    mentioned: readonly MentionedEntry[],
    eventNames: readonly string[],
    actions: ChatHintActions,
    now: Date,
  ) {
    try {
      const result = await this.gateway.generateObject(
        'chat.hint',
        {
          promptVersion: CHAT_HINT_PROMPT_VERSION,
          system: chatHintSystem(
            longDate(now, member.timeZone),
            localDateIn(now, member.timeZone),
            member.timeZone,
            actions,
          ),
          messages: [
            {
              role: 'user',
              content: chatHintMessage(
                content,
                mentioned.map((entry) => entry.name),
                eventNames,
              ),
            },
          ],
          schema: ActPlanSchema,
          ...(member.signal === undefined ? {} : { signal: member.signal }),
        },
        { chapterId: member.chapterId, actingUserId: member.userId },
      );
      if (result.status !== 'ok') return null;
      return result.value.action === CHAT_HINT_NO_EVENT ? null : result.value;
    } catch (error) {
      if (!(error instanceof LanguageModelError) || error.kind === 'aborted') {
        throw error;
      }
      this.logger.warn(`Chat hint: the reading failed (${error.kind})`);
      return null;
    }
  }

  /**
   * An event the member can see within two hours of `start` that is this
   * one: the same name (or one holding the other), or one that invites a
   * role the message mentioned, or one whose name holds that role's name.
   * Failing that, a series' meeting of the same name on the same day at
   * another time, not yet over: that week's meeting sits elsewhere, and it
   * is opened to move it (#6300).
   */
  private async onCalendar(
    member: ActMember,
    start: Date,
    name: string | null,
    mentioned: readonly MentionedEntry[],
    now: Date,
  ): Promise<Event | null> {
    // A day either side covers the member's whole local day in any zone.
    const nearby = await this.events.findByChapter(
      member.chapterId,
      member.userId,
      {
        endsAfter: new Date(start.getTime() - DAY_MS).toISOString(),
        startsBefore: new Date(start.getTime() + DAY_MS).toISOString(),
      },
    );
    const roleIds = new Set(mentioned.flatMap((entry) => entry.roleIds));
    const roleNames = mentioned
      .map((entry) => plainName(entry.name))
      .filter(Boolean);
    const wanted = name ? plainName(name) : '';
    const matches = nearby.filter((event) => {
      if (
        Math.abs(Date.parse(event.start_time) - start.getTime()) >
        SAME_TIME_WINDOW_MS
      ) {
        return false;
      }
      const theirs = plainName(event.name);
      if (wanted && theirs && namesOverlap(wanted, theirs)) return true;
      if (roleNames.some((role) => holdsWords(theirs, role))) return true;
      return [
        ...(event.required_role_ids ?? []),
        ...(event.optional_role_ids ?? []),
      ].some((id) => roleIds.has(id));
    });
    const day = localDateIn(start, member.timeZone);
    // Only a series' meeting, still to come: a one-time event of that name
    // earlier the same day, or one already over, is a different gathering.
    const sameDay = nearby.filter((event) => {
      const theirs = plainName(event.name);
      return (
        (event.recurrence_rule !== null || event.parent_event_id !== null) &&
        Date.parse(event.end_time) > now.getTime() &&
        wanted !== '' &&
        theirs !== '' &&
        namesOverlap(wanted, theirs) &&
        localDateIn(new Date(event.start_time), member.timeZone) === day
      );
    });
    return closestTo(start, matches) ?? closestTo(start, sameDay);
  }
}

function closestTo(start: Date, events: Event[]): Event | null {
  return (
    [...events].sort(
      (a, b) =>
        Math.abs(Date.parse(a.start_time) - start.getTime()) -
        Math.abs(Date.parse(b.start_time) - start.getTime()),
    )[0] ?? null
  );
}

/** The events' names, most recent first, once each, for the reading. */
function namesOf(events: readonly Event[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const event of [...events].sort(
    (a, b) => Date.parse(b.start_time) - Date.parse(a.start_time),
  )) {
    const key = plainName(event.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(event.name);
    if (names.length >= CHAT_HINT_EVENT_NAMES_MAX) break;
  }
  return names;
}

/**
 * Whether the chapter meets weekly under `name` without a series (#6300):
 * no event of that name repeats or belongs to a series, and the last
 * {@link WEEKLY_HABIT_MEETINGS} before `start` fell a week apart, on
 * `start`'s weekday in the member's zone, the last of them lately.
 */
export function weeklyHabit(
  events: readonly Event[],
  name: string,
  start: Date,
  timeZone: string,
  now: Date,
): boolean {
  const wanted = plainName(name);
  if (!wanted) return false;
  const same = events.filter((event) => {
    const theirs = plainName(event.name);
    return theirs !== '' && namesOverlap(wanted, theirs);
  });
  if (same.some((event) => event.recurrence_rule || event.parent_event_id)) {
    return false;
  }
  const past = same
    .map((event) => Date.parse(event.start_time))
    .filter((at) => Number.isFinite(at) && at < start.getTime())
    .sort((a, b) => b - a)
    .slice(0, WEEKLY_HABIT_MEETINGS);
  if (past.length < WEEKLY_HABIT_MEETINGS) return false;
  if (now.getTime() - past[0] > WEEKLY_HABIT_RECENT_DAYS * DAY_MS) {
    return false;
  }
  const weekday = weekdayIn(start, timeZone);
  for (let i = 0; i < past.length; i += 1) {
    if (weekdayIn(new Date(past[i]), timeZone) !== weekday) return false;
    if (i > 0 && Math.abs(past[i - 1] - past[i] - 7 * DAY_MS) > WEEK_DRIFT_MS) {
      return false;
    }
  }
  return true;
}

function weekdayIn(at: Date, timeZone: string): number {
  const [year, month, day] = localDateIn(at, timeZone).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** A role or tier the message mentioned, with the role ids it stands for. */
export interface MentionedEntry {
  name: string;
  roleIds: string[];
}

/**
 * The roles and tiers a message `@`-mentions, by the chapter's names for
 * them, read with the same tokenizer the send used (a spaced name is one
 * mention). A member's name is not one: a hint invites by role.
 */
export function mentionedAudience(
  content: string,
  options: AudienceOptions,
): MentionedEntry[] {
  const roles = [
    ...options.tiers.flatMap((tier) => tier.roles),
    ...options.untiered,
  ];
  const candidates: MentionedEntry[] = [
    ...options.tiers.map((tier) => ({
      name: tier.name,
      roleIds: tier.roles.map((role) => role.id),
    })),
    ...roles.map((role) => ({ name: role.name, roleIds: [role.id] })),
  ];
  const spaced = candidates
    .map((entry) => entry.name)
    .filter((name) => /\s/.test(name))
    .sort((a, b) => b.length - a.length);
  const found: MentionedEntry[] = [];
  for (const token of extractMentionTokens(content, { names: spaced })) {
    const lower = token.toLowerCase();
    const entry = candidates.find((item) => item.name.toLowerCase() === lower);
    if (entry && !found.includes(entry)) found.push(entry);
  }
  return found;
}

/**
 * The plan with only what the member's own words can say. The reading is
 * shown chapter text (event and role names), so every field that could
 * change what the card does beyond its name and time is taken from the
 * message or left out: no points, no "required", no description, a place
 * only when the message says it, and a repeat only when it says one.
 */
export function fromTheMessage(plan: ActPlan, message: string): ActPlan {
  const said = plainName(message);
  const location =
    plan.location && said.includes(plainName(plan.location))
      ? plan.location
      : null;
  return {
    ...plan,
    people: [],
    everyone_who_attended: false,
    event_name: null,
    amount: null,
    required: null,
    details: null,
    location,
    repeats: REPEAT_SAID.test(message) ? plan.repeats : null,
  };
}

/**
 * A to-do's plan with only what the reading may say: its title and when it
 * is due. Who it is for is never the reading's: {@link taskWhoOf} sets it.
 */
export function taskFromTheMessage(plan: ActPlan): ActPlan {
  return {
    ...plan,
    action: 'create_task',
    people: [],
    everyone_who_attended: false,
    event_name: null,
    end_time: null,
    amount: null,
    required: null,
    details: null,
    location: null,
    repeats: null,
    task: null,
  };
}

/** "Can someone", "anyone": one of them does it. */
const SOMEONE_SAID = /\b(?:someone|somebody|anyone|any one|a volunteer)\b/i;

/** Mentions that reach everyone in the channel, not someone in particular. */
const BROAD_MENTIONS = new Set(['here', 'channel', 'everyone', 'all']);

/**
 * Who a to-do is for, from the message's own `@`-tokens (#6301), or null
 * for "Who?" on the card:
 *
 * - One role, tier or group, and nobody else: that set's, by its id. One
 *   task up for grabs when the message says "someone", else one each.
 * - Only members: every member the send resolved (`ChatMessage.mentions`)
 *   but the sender; one claims it when it says "someone". Not on a reply,
 *   whose mentions also hold the quoted author's ping, which no token names.
 * - Two sets, a set and people, `@here`-like mentions, or none: "Who?".
 */
export function taskWhoOf(
  message: ChatMessage,
  senderId: string,
  options: AudienceOptions,
): TaskWho | null {
  const content = message.content ?? '';
  const sets: { name: string; target: TaskWhoTarget }[] = [
    ...options.tiers.map((tier) => ({
      name: tier.name,
      target: { kind: 'tier' as const, id: tier.id },
    })),
    ...[
      ...options.tiers.flatMap((tier) => tier.roles),
      ...options.untiered,
    ].map((role) => ({
      name: role.name,
      target: { kind: 'role' as const, id: role.id },
    })),
    ...options.groups.map((group) => ({
      name: group.name,
      target: { kind: 'group' as const, id: group.id },
    })),
  ];
  const spaced = sets
    .map((set) => set.name)
    .filter((name) => /\s/.test(name))
    .sort((a, b) => b.length - a.length);
  const tokens = extractMentionTokens(content, { names: spaced });
  if (tokens.some((token) => BROAD_MENTIONS.has(token.toLowerCase()))) {
    return null;
  }
  const kind = SOMEONE_SAID.test(content) ? 'someone' : 'each';
  const named = tokens.map((token) =>
    sets.filter((set) => set.name.toLowerCase() === token.toLowerCase()),
  );
  // A name two sets share is neither: the sender picks.
  if (named.some((matches) => matches.length > 1)) return null;
  const found = named.flat();
  if (found.length > 0) {
    return found.length === 1 && tokens.length === 1
      ? { kind, target: found[0].target }
      : null;
  }
  if (message.reply_to_id) return null;
  const people = [...new Set(message.mentions ?? [])]
    .filter((id) => id !== senderId)
    .slice(0, TASK_PEOPLE_MAX);
  if (people.length === 0) return null;
  if (people.length === 1) return { kind: 'person', userId: people[0] };
  return { kind, target: { kind: 'people', userIds: people } };
}

/** Words that say a gathering happens again. */
const REPEAT_SAID =
  /\b(?:every|weekly|biweekly|monthly|each (?:week|month)|(?:mon|tues|wednes|thurs|fri|satur|sun)days)\b/i;

/** "cabinet meeting" and "cabinet" are the same gathering; "chapter" and "cabinet" are not. */
function namesOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 4 && holdsWords(long, short);
}

/** `name` holds `words` as whole words: "pr" is not in "professional". */
function holdsWords(name: string, words: string): boolean {
  return words.length > 0 && ` ${name} `.includes(` ${words} `);
}

function readStart(payload: unknown): Date | null {
  const value = (payload as { start_time?: unknown } | null)?.start_time;
  if (typeof value !== 'string') return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

function readName(payload: unknown): string | null {
  const value = (payload as { name?: unknown } | null)?.name;
  return typeof value === 'string' ? value : null;
}

function readDueDate(payload: unknown): string | null {
  const value = (payload as { due_date?: unknown } | null)?.due_date;
  return typeof value === 'string' && value.length > 0 ? value : null;
}
