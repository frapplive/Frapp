import { Inject, Injectable, Logger } from '@nestjs/common';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { Event } from '#domain/entities/event.entity';
import {
  EVENT_TENTATIVE_LABEL,
  eventIsDated,
  eventLimitsAudience,
  eventTiming,
  isRepeatRule,
  memberLabel,
  type MentionPick,
} from '@repo/validation';
import { typedCardNote } from '#domain/utils/card-note';
import { NotificationService } from './notification.service';
import type { NotifyPayload, NotifyRecipient } from './notification.service';
import { ChatSendService } from './chat-send.service';
import { ChatCardService } from './chat-card.service';
import { RbacService } from './rbac.service';
import { memberAttendance } from './event-role-targeting';
import type { EventAttendanceStatus as EventAttendance } from '@repo/validation';
import type { CreateEventInput, UpdateEventInput } from './event-input';
import {
  DEFAULT_PUSH_TIME_ZONE,
  formatEventDays,
  formatEventWhen,
  joinFacts,
} from './push-copy';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/** Where an event's card goes, and the note sent with it (#8187). */
export interface EventCardSend {
  chapter_id: string;
  channel_id: string;
  sender_id: string;
  client_message_id: string;
  content?: string | null;
  mention_picks?: readonly MentionPick[] | null;
}

/** What an edit moved that members are told about. */
export type EventChange = 'time' | 'place' | 'time_and_place';

/** A location as a member would compare it: blank is none. */
function placeOf(location: string | null | undefined): string | null {
  const trimmed = location?.trim();
  return trimmed ? trimmed : null;
}

function sameInstant(a: string, b: string): boolean {
  return new Date(a).getTime() === new Date(b).getTime();
}

/**
 * Whether a dated event's days moved (#6098): its timing, first or last day.
 * Its instants are only the saving request's midnights, so a re-save from
 * another zone shifts them without moving the event, and they're ignored.
 */
function datedTimeChanged(
  before: Partial<Pick<Event, 'timing' | 'start_date' | 'end_date'>>,
  patch: Pick<UpdateEventInput, 'timing' | 'start_date' | 'end_date'>,
): boolean {
  const pick = <T>(value: T | undefined, fallback: T): T =>
    value !== undefined ? value : fallback;
  return (
    eventTiming({ timing: pick(patch.timing, before.timing) }) !==
      eventTiming(before) ||
    (pick(patch.start_date, before.start_date) ?? null) !==
      (before.start_date ?? null) ||
    (pick(patch.end_date, before.end_date) ?? null) !==
      (before.end_date ?? null)
  );
}

/**
 * Which of when and where `patch` actually moves on `before`, or null when it
 * moves neither. Compares values, not key presence: a client that
 * round-trips the whole event (web did until #3667; an older build still may)
 * sends a rename carrying the same times and location, and announcing that as
 * "rescheduled" would push the whole chapter for a typo fix. Instants are compared as instants (`+00:00` vs `Z` is no change), and a
 * new recurrence pattern counts as a change of time. An event dated before or
 * after the edit (all day, time TBD) compares its timing and days instead of
 * its instants; a switch between timed and dated is a change of time.
 */
export function eventChangeOf(
  before: Pick<
    Event,
    'start_time' | 'end_time' | 'location' | 'recurrence_rule'
  > &
    Partial<Pick<Event, 'timing' | 'start_date' | 'end_date'>>,
  patch: Pick<
    UpdateEventInput,
    | 'start_time'
    | 'end_time'
    | 'location'
    | 'recurrence_rule'
    | 'timing'
    | 'start_date'
    | 'end_date'
  >,
): EventChange | null {
  const dated =
    eventIsDated(before) ||
    (patch.timing !== undefined && eventIsDated({ timing: patch.timing }));
  const instantMoved = dated
    ? datedTimeChanged(before, patch)
    : (patch.start_time !== undefined &&
        !sameInstant(patch.start_time, before.start_time)) ||
      (patch.end_time !== undefined &&
        !sameInstant(patch.end_time, before.end_time));
  const time =
    instantMoved ||
    (patch.recurrence_rule !== undefined &&
      (patch.recurrence_rule ?? null) !== (before.recurrence_rule ?? null));
  const place =
    patch.location !== undefined &&
    placeOf(patch.location) !== placeOf(before.location);
  if (time && place) return 'time_and_place';
  if (time) return 'time';
  if (place) return 'place';
  return null;
}

/**
 * What the chapter hears about an event write: the new-event and
 * rescheduled pushes and the `/event` chat card. Every one of these is a best-effort
 * side effect of a committed row — the row is the source of truth, so nothing
 * here ever rolls a write back. Split out of `EventService` (#3270).
 */
@Injectable()
export class EventAnnouncementService {
  private readonly logger = new Logger(EventAnnouncementService.name);

  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    private readonly notificationService: NotificationService,
    private readonly chatSends: ChatSendService,
    private readonly chatCards: ChatCardService,
    private readonly rbac: RbacService,
  ) {}

  /**
   * Announce a newly scheduled event to everyone it is for, except whoever
   * scheduled it. Silent priority, and best-effort: a failed push never fails
   * the create. A series is announced once, as its pattern, never once per
   * occurrence (`create` calls this for the parent only).
   *
   * Each member reads the event's own name as the title and, in the body,
   * whether it is required of *them*, when it is in their own zone, and where:
   * "Chapter" / "Required · Monday, November 9, 8–9 PM · The Lodge"
   * (`spec/behavior/notifications.md` § What a push says).
   */
  async notifyEventCreated(
    chapterId: string,
    event: Event,
    actorId?: string,
  ): Promise<void> {
    try {
      await this.notifyAudience(
        chapterId,
        event,
        actorId,
        'SILENT',
        (copy) => ({
          title: event.name,
          body: joinFacts(
            ...statusFacts(event, copy.attendance),
            copy.when,
            event.location,
          ),
        }),
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'event-created-announce-failed',
        message: `Failed to send the new event push (event ${event.id}, chapter ${chapterId})`,
        error,
      });
    }
  }

  /**
   * Returns whether the card posted, or `undefined` when no card was due —
   * the three-way distinction `card_posted` publishes.
   *
   * channel_id and client_message_id are paired (the optimistic placeholder
   * is keyed on client_message_id). If only one is supplied the card is
   * skipped and the client's placeholder would hang — surface that, and omit
   * the flag: no card was attempted.
   */
  async tryPostEventCard(
    input: CreateEventInput,
    parent: Event,
  ): Promise<boolean | undefined> {
    if (Boolean(input.channel_id) !== Boolean(input.client_message_id)) {
      this.logger.warn(
        'Event card not posted: channel_id and client_message_id must be supplied together',
        { chapterId: input.chapter_id, eventId: parent.id },
      );
    }
    if (!input.channel_id || !input.client_message_id || !input.created_by) {
      return undefined;
    }

    try {
      await this.postEventCard(parent, {
        chapter_id: input.chapter_id,
        channel_id: input.channel_id,
        sender_id: input.created_by,
        client_message_id: input.client_message_id,
        content: input.content,
        mention_picks: input.mention_picks,
      });
      return true;
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Failed to post event card to chat (event ${parent.id}, channel ${input.channel_id}, chapter ${input.chapter_id})`,
        error,
      );
      return false;
    }
  }

  /**
   * Post an existing event's card into a channel (#8187): the composer's card
   * for an event the member can already read, as a task's is linked
   * (`TaskCardService.shareToChat`). The same card `/event` posts, sent as the
   * member who shared it. The caller has checked the member may read the
   * event (`EventService.shareToChat`); channel access is re-checked by
   * `ChatSendService.sendMessage`, and a retry with the same `client_message_id`
   * posts nothing new.
   */
  async shareEventCard(event: Event, card: EventCardSend): Promise<void> {
    await this.postEventCard(event, { ...card, linked: true });
  }

  /**
   * Post an event into a channel, in the one of two shapes its audience
   * allows (#8279, `spec/behavior/events.md` § An event that leaves anyone out):
   *
   * - An event that invites everyone posts the `kind:"event"` card. The
   *   creator's name is resolved here and the details embedded in the payload
   *   so the snapshot stays a correct record even if the event is later
   *   edited; each reader's client brings it up to date from its own read.
   * - An event that leaves anyone out posts its record mention instead: the
   *   event's token, then the note (`ChatCardService.sendRecordMention`), as a
   *   document sent with Send in chat goes. The row carries no name, time or
   *   place, so the message, its push, a notification row and a search over
   *   it never tell a member the event leaves out what it is. Each reader's
   *   client reads the event for itself and draws its card, or "Private
   *   event" to one the read gate (#1463) turns away.
   *
   * With a note (#8187) the note is the message's text and the payload says
   * `content_is_label: false`; with none, the text is the line below and it
   * says `content_is_label: true`.
   */
  private async postEventCard(
    event: Event,
    card: EventCardSend & { linked?: boolean },
  ): Promise<void> {
    if (eventLimitsAudience(event)) {
      await this.chatCards.sendRecordMention({
        record: { kind: 'event', id: event.id },
        chapter_id: card.chapter_id,
        channel_id: card.channel_id,
        sender_id: card.sender_id,
        content: card.content,
        client_message_id: card.client_message_id,
        mention_picks: card.mention_picks,
      });
      return;
    }
    const note = typedCardNote(card.content);
    const payload = {
      event_id: event.id,
      name: event.name,
      start_time: event.start_time,
      end_time: event.end_time,
      location: event.location ?? null,
      point_value: event.point_value,
      is_mandatory: event.is_mandatory,
      // Who the event asks for, so the card can offer Can't make it to the
      // members it requires without reading the event (#4660). A snapshot,
      // like the rest: the event page reads the live answer.
      required_role_ids: event.required_role_ids ?? [],
      optional_role_ids: event.optional_role_ids ?? [],
      excluded_role_ids: event.excluded_role_ids ?? [],
      required_user_ids: event.required_user_ids ?? [],
      optional_user_ids: event.optional_user_ids ?? [],
      excluded_user_ids: event.excluded_user_ids ?? [],
      others_invited: event.others_invited ?? true,
      check_in_opens_minutes: event.check_in_opens_minutes,
      created_at: event.created_at,
      content_is_label: note === null,
    };

    await this.chatSends.sendMessage({
      chapter_id: card.chapter_id,
      channel_id: card.channel_id,
      sender_id: card.sender_id,
      content: note ?? (await this.eventCardLine(event, card)),
      kind: 'event',
      payload,
      client_message_id: card.client_message_id,
      mention_picks: note === null ? null : (card.mention_picks ?? null),
      system_originated: true,
    });
  }

  /**
   * An edit has left people out of these events (#8279): their posted
   * `kind:"event"` cards, snapshots of details every reader of the channel
   * was shown, turn into the events' record mentions, which each reader's
   * client names only to someone the event still invites. Best-effort, as
   * every announcement is: the edit has landed, and a card left as it was
   * is what happened before this existed.
   */
  async privatizeCards(
    chapterId: string,
    events: Event[],
    /**
     * Rows a series edit replaced (#8279): gone now, they are judged by the
     * series they belonged to, the first of `events`.
     */
    replacedIds: readonly string[] = [],
  ): Promise<void> {
    const ids = events
      .filter((event) => eventLimitsAudience(event))
      .map((event) => event.id);
    if (events[0] && eventLimitsAudience(events[0])) ids.push(...replacedIds);
    if (ids.length === 0) return;
    try {
      await this.chatCards.privatizeEventCards(chapterId, ids);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'event-cards-privatize-failed',
        message: `Failed to make the posted cards of events left out of their audience private (chapter ${chapterId}, events ${ids.join(', ')})`,
        error,
      });
    }
  }

  /**
   * Tell the members just invited to an event one by one (#8279, Invite from
   * the composer): the new-event push, to them alone, so the event reaches
   * them as it reached everyone it invited when it was made. Best-effort.
   */
  async notifyInvited(
    chapterId: string,
    event: Event,
    userIds: readonly string[],
    actorId: string,
  ): Promise<void> {
    if (userIds.length === 0) return;
    try {
      await this.notifyAudience(
        chapterId,
        event,
        actorId,
        'NORMAL',
        (copy) => ({
          title: event.name,
          body: joinFacts(
            "You're invited",
            ...statusFacts(event, copy.attendance),
            copy.when,
            event.location,
          ),
        }),
        new Set(userIds),
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'event-invited-announce-failed',
        message: `Failed to send the invite push (event ${event.id}, chapter ${chapterId})`,
        error,
      });
    }
  }

  /**
   * The card's one line, the text a build that can't draw the card shows:
   * "Jane scheduled "Chapter" — …" for a create, the event alone for a share,
   * which doesn't say the sender scheduled it.
   *
   * The server has no creator-timezone context, so the snapshot time is
   * rendered explicitly in UTC (labelled) rather than the API host's local
   * zone. The event card itself localises start_time per viewer. A dated
   * event (#6098) names its days, which are zone-free, never a time.
   */
  private async eventCardLine(
    event: Event,
    card: { sender_id: string; linked?: boolean },
  ): Promise<string> {
    const startLabel =
      formatEventDays(event) ??
      `${new Date(event.start_time).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      })} UTC`;
    const locationSuffix = event.location ? ` at ${event.location}` : '';
    const when = `"${event.name}" — ${joinFacts(
      event.is_tentative && EVENT_TENTATIVE_LABEL,
      startLabel,
    )}${locationSuffix}`;
    if (card.linked) return when;
    const users = await this.userRepo.findByIds([card.sender_id]);
    const creatorName = memberLabel(
      users.find((u) => u.id === card.sender_id)?.display_name,
      card.sender_id,
    );
    return `${creatorName} scheduled ${when}`;
  }

  /**
   * Announce an edit that changes where or when members need to be, to
   * everyone the event is for, except whoever made the edit. Silent for
   * cosmetic edits, and best-effort: the row is the source of truth, so a
   * failed push never rolls the update back.
   *
   * "Chapter rescheduled" / "Now Tuesday, November 10, 8–9 PM · Required", or
   * "Chapter moved" / "Now at The Lodge · Monday, November 9, 8–9 PM". A series edit
   * is one push naming the new pattern.
   */
  async notifyEventUpdated(
    chapterId: string,
    updated: Event,
    change: EventChange | null,
    actorId?: string,
  ): Promise<void> {
    if (!change) return;
    try {
      await this.notifyAudience(
        chapterId,
        updated,
        actorId,
        'NORMAL',
        ({ when, attendance }) => {
          if (change === 'place') {
            return {
              title: `${updated.name} moved`,
              body: joinFacts(
                updated.location
                  ? `Now at ${updated.location}`
                  : 'No location set now',
                when,
                ...statusFacts(updated, attendance),
              ),
            };
          }
          return {
            title: `${updated.name} rescheduled`,
            body: joinFacts(
              `Now ${lowerFirst(when)}`,
              change === 'time_and_place' &&
                (updated.location ? `at ${updated.location}` : null),
              ...statusFacts(updated, attendance),
            ),
          };
        },
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'event-updated-announce-failed',
        message: `Failed to send the rescheduled event push (event ${updated.id}, chapter ${chapterId})`,
        error,
      });
    }
  }

  /**
   * Send `copy` to every member the event is for, with what it asks of each
   * of them, leaving out `actorId`: whoever scheduled or moved it already
   * knows, and a push about your own action reads as noise.
   *
   * The audience follows the event's read rule (attendance by role): a member
   * the event does not invite is left out; without that, the push named a
   * role-targeted event (and deep-linked to it) for every member, even one who
   * correctly 404s reading the event itself (#1463).
   */
  private async notifyAudience(
    chapterId: string,
    event: Event,
    actorId: string | undefined,
    priority: NotifyPayload['priority'],
    write: (copy: { attendance: EventAttendance; when: string }) => {
      title: string;
      body: string;
    },
    /** Only these members, of those the event is for. */
    only?: ReadonlySet<string>,
  ): Promise<void> {
    const [members, alumniRoleId, actorZone] = await Promise.all([
      this.memberRepo.findByChapter(chapterId),
      // Only the Required/Optional label for alumni depends on it, so a
      // failed read costs that label, never the push.
      this.rbac.getAlumniRoleId(chapterId).catch(() => null),
      actorId ? this.notificationService.timeZoneFor(actorId) : null,
    ]);

    const attendanceByUser = new Map<string, EventAttendance>();
    for (const member of members) {
      if (member.user_id === actorId) continue;
      if (only && !only.has(member.user_id)) continue;
      const attendance = memberAttendance(
        event,
        member.role_ids,
        alumniRoleId,
        member.user_id,
      );
      if (attendance !== 'not_invited') {
        attendanceByUser.set(member.user_id, attendance);
      }
    }
    if (attendanceByUser.size === 0) return;

    const recurrence = isRepeatRule(event.recurrence_rule)
      ? event.recurrence_rule
      : null;
    // A recipient with no zone of their own reads the event in its
    // scheduler's zone (members share a campus), labelled, so a guess is never
    // presented as their own clock.
    const when = (recipient: NotifyRecipient | null): string =>
      formatEventWhen(event.start_time, event.end_time, {
        timeZone: recipient?.timeZone ?? actorZone ?? DEFAULT_PUSH_TIME_ZONE,
        labelZone: !recipient?.timeZone,
        recurrence,
        dates: event,
      });

    const payload: NotifyPayload = {
      // What a caller that cannot personalize would show; every recipient
      // here reads their own `personalize` result instead.
      ...write({ attendance: 'optional', when: when(null) }),
      priority,
      category: 'events',
      data: { target: { screen: 'events', eventId: event.id } },
      personalize: (recipient) =>
        write({
          attendance: attendanceByUser.get(recipient.userId) ?? 'optional',
          when: when(recipient),
        }),
    };
    await this.notificationService.notifyMembers(
      chapterId,
      [...attendanceByUser.keys()],
      payload,
    );
  }
}

/**
 * What the event asks of the member, then whether it's on: "Required",
 * "Optional", and "Tentative" when it might not happen (#6098). An event on
 * the calendar only asks nothing of anyone, so it names no attendance.
 */
function statusFacts(
  event: Pick<Event, 'is_tentative' | 'calendar_only'>,
  attendance: EventAttendance,
): (string | null)[] {
  return [
    event.calendar_only ? null : attendanceLabel(attendance),
    event.is_tentative ? EVENT_TENTATIVE_LABEL : null,
  ];
}

/** "Required" / "Optional": the first thing a member needs to know. */
function attendanceLabel(attendance: EventAttendance): string | null {
  switch (attendance) {
    case 'required':
      return 'Required';
    case 'optional':
      return 'Optional';
    case 'not_invited':
      return null;
  }
}

/** "Monday, November 9" stays; "Every Monday" reads "every Monday" after "Now". */
function lowerFirst(text: string): string {
  return text.startsWith('Every') || text.startsWith('Monthly')
    ? text.charAt(0).toLowerCase() + text.slice(1)
    : text;
}
