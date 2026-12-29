import { Injectable } from '@nestjs/common';
import { eventTakesAttendance } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { EventAgendaItem } from '@repo/validation';
import { AttendanceService } from '../../../attendance.service';
import { EventExcuseService } from '../../../event-excuse.service';
import { EventService } from '../../../event.service';
import { memberAttendance } from '../../../event-role-targeting';
import { MemberService } from '../../../member.service';
import { oneLine } from '../../ask-lines';
import type {
  AgentReadTool,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import { cutPoint, partArg } from '../long-text';
import {
  clockTime,
  count,
  dayArg,
  found,
  liveSource,
  nothing,
  quoted,
  TEXT_BUDGET,
  todayLine,
  wordsArg,
} from './chapter-tool-kit';
import {
  ambiguityNote,
  choiceNote,
  ATTENDANCE_WORDS,
  eventHeadline,
  findEvent,
} from './event-lines';

/** The agenda's items, in order, at most this many. */
const AGENDA_SHOWN = 30;

/** The event's agenda (#7997), so an item can be added to the right one. */
function agendaLine(agenda: readonly EventAgendaItem[] | undefined): string {
  const items = agenda ?? [];
  if (items.length === 0) return 'Agenda: none yet.';
  const shown = items
    .slice(0, AGENDA_SHOWN)
    .map(
      (item, index) =>
        `${index + 1}. ${quoted(item.text)}${item.done ? ' (done)' : ''}`,
    );
  const more = items.length - shown.length;
  return `Agenda: ${shown.join(' ')}${more > 0 ? ` and ${more} more` : ''}.`;
}

/**
 * An event page is only as current as its last edit, and a chapter that moves
 * a meeting an hour before it often just says so in a channel.
 */
const MOVED_IN_CHAT_NOTE =
  'A change of time or place is sometimes only announced in a channel, which search_messages finds. Mention it only if you find a change.';

/** Kept for the organizer's notes when the description is long too. */
const NOTES_SHARE = 2_000;
/** A few words of the notes after a long description are not worth starting. */
const NOTES_START_MIN = 400;
/**
 * Everything a part says that isn't the event's name, agenda or words: the
 * labels, today's date and what the asker's own attendance is. Fixed, so an
 * event comes apart the same way whoever asks, and part 2 starts where part 1
 * ended.
 */
const OTHER_LINES = 600;

/** What one part gives of the event's description and organizer's notes. */
interface EventWords {
  description: string;
  notes: string;
}

/**
 * The description and the organizer's notes as parts that each fit one
 * result: all of both in the first when they fit in `room`, and the rest in
 * later ones, which hold `laterRoom` as they give little else. The two run to
 * 25,000 characters, past what one result holds.
 */
function eventParts(
  event: { description?: string | null; notes?: string | null },
  room: number,
  laterRoom: number,
): EventWords[] {
  const flat = (text?: string | null) =>
    (text ?? '').replace(/\s+/g, ' ').trim();
  const start = (text: string, max: number) => {
    if (text.length <= max) return text;
    return max < NOTES_START_MIN ? '' : text.slice(0, cutPoint(text, max));
  };
  let left = { description: flat(event.description), notes: flat(event.notes) };
  const parts: EventWords[] = [];
  do {
    const [max, share] =
      parts.length > 0 ? [laterRoom, 0] : [room, NOTES_SHARE];
    const description = start(
      left.description,
      max - Math.min(left.notes.length, share),
    );
    const notes = start(left.notes, max - description.length);
    parts.push({ description, notes });
    left = {
      description: left.description.slice(description.length).trimStart(),
      notes: left.notes.slice(notes.length).trimStart(),
    };
  } while (left.description || left.notes);
  return parts;
}

/** The lines a part gives of the event's words, marked when more follows. */
function wordLines(parts: readonly EventWords[], part: number): string[] {
  const line = (label: string, key: keyof EventWords) => {
    const text = parts[part - 1][key];
    if (!text) return [];
    const next = parts.findIndex((later, at) => at >= part && later[key]);
    return [
      `${label}${part > 1 ? ', continued' : ''}: ${quoted(text, text.length)}${next === -1 ? '' : `, and more in part ${next + 1}`}.`,
    ];
  };
  return [
    ...line('About', 'description'),
    ...line("Organizer's notes", 'notes'),
  ];
}

const input = z.object({
  event: wordsArg(
    'The event\'s name or part of it, for example formal or chapter meeting, or its id ("event:...") from an earlier result or from what the member had open. Empty to find it by day alone.',
    120,
  ),
  on: dayArg(
    'The day the event is on, YYYY-MM-DD, when the name alone fits several (a weekly meeting). Empty for the nearest one.',
  ),
  part: partArg('an event with long notes'),
});
type Args = z.infer<typeof input>;

/**
 * One event in full, with what the asker's own event page shows about them:
 * `GET /v1/events/:id`, `GET /v1/events/:id/attendance/me` and `GET
 * /v1/events/:id/excuses/me`.
 */
@Injectable()
export class OpenEventAgentTool implements AgentReadTool<Args> {
  readonly name = 'open_event';
  readonly description =
    "One event in full, found by its name, its day or both: when and where it is, what it is about, the organizer's notes, its agenda, whether the asking member must attend, whether they checked in, and where their excuse stands. Long notes come a part at a time. Use it after the events tool when a question is about one event.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'events';
  readonly effect = 'read' as const;
  readonly input = input;
  readonly reading = 'Opening an event';

  constructor(
    private readonly events: EventService,
    private readonly attendance: AttendanceService,
    private readonly excuses: EventExcuseService,
    private readonly members: MemberService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, userId, timeZone } = context;
    if (!args.event && !args.on) {
      return nothing(context, 'Give the name of the event, its day, or both.');
    }
    const foundEvent = await findEvent(this.events, args, context, 'upcoming');
    const event = foundEvent.event;
    if (!event) {
      return nothing(
        context,
        choiceNote(foundEvent, context.timeZone) ??
          'No event fits that. The events tool lists the calendar.',
      );
    }
    const headline = `${eventHeadline(event, context)}.`;
    const agenda = agendaLine(event.agenda);
    const laterRoom = TEXT_BUDGET - OTHER_LINES - headline.length;
    const parts = eventParts(event, laterRoom - agenda.length, laterRoom);
    if (args.part > parts.length) {
      return nothing(
        context,
        `That event has ${count(parts.length, 'part')}, so there is no part ${args.part}.`,
      );
    }
    const partNote =
      parts.length > 1
        ? `Part ${args.part} of ${parts.length}.${
            args.part < parts.length
              ? ` Pass part ${args.part + 1} for the rest of what is written about it.`
              : ''
          }`
        : null;
    const later = args.part > 1;
    const result = (lines: string[], notes: (string | null)[]) =>
      found(
        context,
        liveSource({
          // A later part has an id of its own, as long minutes do: a turn
          // keeps one text for each id, and hands the whole of it over again
          // with every read.
          id: `event:${event.id}${later ? `:${args.part}` : ''}`,
          kind: 'events',
          audience: { type: 'asker' },
          title: 'Events',
          detail: `${oneLine(event.name)}${later ? ', continued' : ''}`,
          date: event.start_time,
          page: 'events',
          lines,
        }),
        null,
        notes.filter(Boolean).join(' ') || null,
      );
    const about = ambiguityNote(foundEvent, context.timeZone);
    if (later) {
      return result(
        [headline, ...wordLines(parts, args.part)],
        [about, partNote],
      );
    }
    const [mine, excuse, member] = await Promise.all([
      this.attendance.getMyAttendance(event.id, userId, chapterId),
      this.excuses.getMine(event.id, userId, chapterId),
      this.members.findByUserAndChapter(userId, chapterId),
    ]);
    const over = Date.parse(event.end_time) < context.now.getTime();
    const asked = memberAttendance(event, member.role_ids ?? [], userId);
    return result(
      [
        todayLine(context),
        headline,
        event.calendar_only && asked !== 'not_invited'
          ? 'It is on the calendar for information: nobody checks in or earns points for it.'
          : asked === 'required'
            ? over
              ? 'You were required to attend.'
              : 'You are required to attend.'
            : asked === 'optional'
              ? 'It is optional for you.'
              : over
                ? 'You were not invited.'
                : 'You are not invited.',
        event.point_value > 0
          ? `It is worth ${event.point_value} points.`
          : 'It is worth no points.',
        ...wordLines(parts, 1),
        agenda,
        !eventTakesAttendance(event)
          ? null
          : mine
            ? `Your attendance: ${ATTENDANCE_WORDS[mine.status]}${mine.check_in_time ? `, checked in at ${clockTime(mine.check_in_time, timeZone)}` : ''}.`
            : over
              ? 'Your attendance: nothing was recorded for you.'
              : 'Your attendance: you have not checked in.',
        excuse.excuse
          ? `Your excuse: ${excuse.excuse.status === 'APPROVED' ? 'approved' : excuse.excuse.status === 'DECLINED' ? 'declined' : 'sent and waiting for an answer'}.`
          : null,
      ].filter((line): line is string => Boolean(line)),
      [about, partNote, over ? null : MOVED_IN_CHAT_NOTE],
    );
  }
}
