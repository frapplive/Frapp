import { Injectable } from '@nestjs/common';
import {
  agendaCheckOffOpen,
  agendaSectionOf,
  normalizeAgendaText,
  type EventAgendaFromMessage,
  type EventAgendaItem,
} from '@repo/validation';
import type { Event } from '#domain/entities/event.entity';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';
import { nextMeetingByChannel } from '#domain/utils/event-channel';
import { ChannelAccessService } from './channel-access.service';
import { ChatChannelListService } from './chat-channel-list.service';
import { isEventVisibleWith } from './event-role-targeting';
import { assertAgendaOpen, EventService } from './event.service';
import { FrappLinkChecker } from './frapp-link/frapp-link-checker.service';
import { RbacService } from './rbac.service';

/** How far ahead a channel's header looks for its next meeting. */
const NEXT_MEETING_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Who in a conversation an event leaves out, before it is shared there
 * (#8279), and whether the caller may invite them.
 */
export interface EventChannelReach {
  /** Everyone who reads the conversation, the caller included. */
  members: number;
  /**
   * The readers someone chose to leave out of the event, by user id: not those
   * the Events switches leave out of every event for everyone (#8816).
   */
  left_out: string[];
  /** Whether the caller may invite them as optional. */
  can_invite: boolean;
  /** Whether the caller may invite them as required. */
  can_require: boolean;
}

/**
 * A channel's next meeting, and adding to its agenda from chat (#7689,
 * `spec/behavior/events.md` § Shows in a channel and § Agenda and
 * attachments).
 *
 * Here rather than with the chat services because `EventModule` imports
 * `ChatModule`, never the other way round: this reads both.
 */
@Injectable()
export class EventChannelService {
  constructor(
    private readonly events: EventService,
    private readonly chatChannelLists: ChatChannelListService,
    private readonly rbac: RbacService,
    private readonly links: FrappLinkChecker,
    private readonly channelAccess: ChannelAccessService,
  ) {}

  /**
   * `GET /v1/events/{id}/channel-reach` (#8279): of everyone who reads
   * `channelId`, who the event leaves out, so the composer can say so before
   * Send and offer Invite. Sharing changes no one's access: a reader it
   * leaves out sees "Private event". The caller must see the event and read
   * the channel; either refused is a 404, so neither's existence leaks.
   * Nothing here tells the caller more than the event's own page does: who
   * it invites is on it.
   *
   * A reader the chapter's Events switches leave out of every event for
   * everyone, or who has no base role yet, isn't counted (#8816): nobody left
   * them out of this one, and most events would warn about them. One the
   * event names Not invited by name was left out by choice, and is.
   *
   * One chapter-wide resolve however many read the channel
   * (`channelReaders`), and the event's own read gate
   * (`isEventVisibleWith`) on each.
   */
  async reach(
    chapterId: string,
    userId: string,
    eventId: string,
    channelId: string,
  ): Promise<EventChannelReach> {
    const event = await this.events.findById(eventId, chapterId, userId);
    const channel = await this.channelAccess.readableOrNotFound(
      channelId,
      chapterId,
      userId,
    );
    const readers = await this.channelAccess.channelReaders(channel, chapterId);
    const unseen = readers.filter(
      (reader) =>
        reader.user_id !== userId && !isEventVisibleWith(event, reader),
    );
    const inclusions =
      unseen.length > 0 ? await this.rbac.inclusions(chapterId) : null;
    const leftOut = unseen
      .filter(
        (reader) =>
          inclusions?.includes('events', reader.role_ids) ||
          event.excluded_user_ids?.includes(reader.user_id),
      )
      .map((reader) => reader.user_id);
    const rights =
      leftOut.length > 0
        ? await this.events.inviteRights(event, chapterId, userId, leftOut)
        : { optional: false, required: false };
    return {
      members: readers.length,
      left_out: leftOut,
      can_invite: rights.optional,
      can_require: rights.required,
    };
  }

  /**
   * Refuses a "Shows in" channel the event can't name: one the member
   * setting it can't read (404 or 403, as any channel read), or a direct
   * conversation. Only whoever can edit events picks one (403 otherwise):
   * every member may create an event, and a member's event must not take
   * over the header of a channel only officers post in. `null` and omitted
   * pass: the same people rule decides.
   */
  async assertShowsIn(
    chapterId: string,
    userId: string,
    channelId: string | null | undefined,
  ): Promise<void> {
    if (!channelId) return;
    if (!(await this.canEdit(chapterId, userId))) {
      throw new NotAllowedError(
        'Only someone who can edit events picks the channel an event shows in.',
      );
    }
    const channel = await this.chatChannelLists.getChannel(
      channelId,
      chapterId,
      userId,
    );
    if (channel.type === 'DM' || channel.type === 'GROUP_DM') {
      throw new InvalidInputError(
        'An event shows in a channel, not a direct conversation.',
      );
    }
  }

  /**
   * Each channel's next meeting, for this member: of the channels they can
   * read and the events they can read, the earliest event that hasn't ended
   * per channel it shows in (`nextMeetingByChannel`). One answer for the
   * whole chat, three reads, so a header never asks per channel.
   *
   * The viewer's own event access is the gate whatever channel an event
   * names: an event shown in a channel is still read only by the people it
   * invites and whoever can edit events.
   */
  async nextMeetings(
    chapterId: string,
    userId: string,
    now: Date = new Date(),
  ): Promise<{ channel_id: string; event: Event }[]> {
    const [channels, events, roles] = await Promise.all([
      this.chatChannelLists.getChannels(chapterId, userId),
      this.events.findByChapter(chapterId, userId, {
        endsAfter: now.toISOString(),
        startsBefore: new Date(
          now.getTime() + NEXT_MEETING_WINDOW_DAYS * DAY_MS,
        ).toISOString(),
      }),
      this.rbac.findByChapter(chapterId),
    ]);
    return [...nextMeetingByChannel(events, channels, roles, now)].map(
      ([channel_id, event]) => ({ channel_id, event }),
    );
  }

  /**
   * Anyone invited adds an item to a meeting's agenda (Paul, 2026-12-11:
   * "Anyone invited adds directly"): whoever can read the event, which is
   * the people it invites and whoever can edit events. The item is stamped
   * with who added it, and with the chat message it came from when the
   * member names one they can read.
   *
   * Until the meeting starts the item joins the agenda's own items. From
   * the start, whoever can edit the event adds to New business, which stays
   * open (#6478), and anyone else is told the agenda is locked. Once the
   * meeting is over nothing is added. Answers the event as saved.
   */
  async addAgendaItem(
    eventId: string,
    chapterId: string,
    userId: string,
    input: { id: string; text: string; from_message?: EventAgendaFromMessage },
    now: Date = new Date(),
  ): Promise<Event> {
    const event = await this.events.findById(eventId, chapterId, userId);
    assertNotOver(event, now);
    const started = agendaCheckOffOpen(event.start_time, now);
    if (started && !(await this.canEdit(chapterId, userId))) {
      assertAgendaOpen(event.start_time, now);
    }
    const text = normalizeAgendaText(input.text);
    if (!text) {
      throw new InvalidInputError('An agenda item needs some text.');
    }
    const fromMessage = input.from_message
      ? await this.readableMessage(chapterId, userId, input.from_message)
      : null;
    const item: EventAgendaItem = {
      id: input.id,
      text,
      done: false,
      added_by: userId,
      ...(fromMessage ? { from_message: fromMessage } : {}),
      ...(started ? { section: 'new_business' as const } : {}),
    };
    const agenda = await this.events.appendAgendaItem(
      eventId,
      chapterId,
      item,
      now,
    );
    return { ...(await this.events.findById(eventId, chapterId)), agenda };
  }

  /**
   * Takes an item off a meeting's agenda: the member who added it, or
   * whoever can edit the event (the chair). The agenda's own items lock at
   * the start for everyone, as on the event page; New business doesn't. An
   * item already gone changes nothing. Answers the event as saved.
   */
  async removeAgendaItem(
    eventId: string,
    chapterId: string,
    userId: string,
    itemId: string,
    now: Date = new Date(),
  ): Promise<Event> {
    const event = await this.events.findById(eventId, chapterId, userId);
    const item = (event.agenda ?? []).find((entry) => entry.id === itemId);
    if (!item) return event;
    const canEdit = await this.canEdit(chapterId, userId);
    if (!canEdit && item.added_by !== userId) {
      throw new NotAllowedError(
        'You can take off an agenda item you added. The chair can take off any.',
      );
    }
    assertNotOver(event, now);
    if (agendaSectionOf(item) !== 'new_business' || !canEdit) {
      assertAgendaOpen(event.start_time, now);
    }
    const agenda = await this.events.removeAgendaItem(
      eventId,
      chapterId,
      itemId,
    );
    return { ...(await this.events.findById(eventId, chapterId)), agenda };
  }

  private canEdit(chapterId: string, userId: string): Promise<boolean> {
    return this.rbac.memberHasAnyPermission(chapterId, userId, [
      SystemPermissions.EVENTS_UPDATE,
    ]);
  }

  /**
   * The message an item names, once it is this chapter's and still there
   * (`FrappLinkChecker`, a 400 otherwise, which also answers the
   * conversation it is really in) and that conversation is one this member
   * can read (`ChatChannelListService.getChannel`, a 403 or 404 otherwise), so an
   * agenda never carries a link its adder couldn't have opened.
   */
  private async readableMessage(
    chapterId: string,
    userId: string,
    from: EventAgendaFromMessage,
  ): Promise<EventAgendaFromMessage> {
    const [checked] = await this.links.checked(
      chapterId,
      [
        {
          id: from.message_id,
          kind: 'message',
          channel_id: from.channel_id,
          message_id: from.message_id,
        },
      ],
      [],
    );
    // The checker answers the conversation the message is really in.
    const channelId =
      checked?.kind === 'message' ? checked.channel_id : from.channel_id;
    const channel = await this.chatChannelLists.getChannel(
      channelId,
      chapterId,
      userId,
    );
    // Everyone invited reads the agenda, and none of them is in the adder's
    // direct conversation: its ids stay out of it.
    if (channel.type === 'DM' || channel.type === 'GROUP_DM') {
      throw new InvalidInputError(
        "A message from a direct conversation can't be linked on an agenda.",
      );
    }
    return { channel_id: channelId, message_id: from.message_id };
  }
}

/** A meeting that is over takes nothing onto its agenda, and gives nothing up. */
function assertNotOver(event: Pick<Event, 'end_time'>, now: Date): void {
  if (Date.parse(event.end_time) > now.getTime()) return;
  throw new ConflictError({
    code: 'event.agenda_over',
    message: 'This meeting is over, so its agenda no longer changes.',
  });
}
