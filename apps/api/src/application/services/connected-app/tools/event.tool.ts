import { Injectable } from '@nestjs/common';
import {
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LINK_PATH,
  eventWebHref,
} from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { Event } from '#domain/entities/event.entity';
import {
  dayArg,
  wordsArg,
} from '../../ask/agent/tools-chapter/chapter-tool-kit';
import {
  ambiguityNote,
  eachEventFirst,
  eventWhenWords,
  findEvent,
} from '../../ask/agent/tools-chapter/event-lines';
import { oneLine } from '../../ask/ask-lines';
import { memberAttendance } from '../../event-role-targeting';
import { EventService } from '../../event.service';
import { capped, item, type AppAnswer } from '../app-answer';
import type { AppTool, AppToolContext } from '../app-tool';
import { eventDay, eventHeading, eventLine } from './when';

/** How many events a name that fits several lists. */
const CHOICES = 6;

const input = z.object({
  event: wordsArg(
    "The event's name or part of it, such as chapter or formal. Say next or last to choose the side of today, as in last chapter. Or event:<id> from an earlier answer. Empty to find it by day alone.",
    120,
  ),
  on: dayArg(
    'The day it is on, YYYY-MM-DD, when the person named a day or the name fits several. Empty for the nearest one.',
  ),
});

/** One event with its agenda: `GET /v1/events/:id`, found by name or day. */
@Injectable()
export class EventAppTool implements AppTool<z.infer<typeof input>> {
  readonly name = 'event';
  readonly title = 'An event';
  readonly description =
    "One event or meeting: when and where it is, whether the person asking has to be there, what it's about, and its agenda. Use it for questions like what's on the agenda for Sunday or when is formal.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'events';
  readonly input = input;

  constructor(private readonly events: EventService) {}

  async run(
    args: z.infer<typeof input>,
    context: AppToolContext,
  ): Promise<AppAnswer> {
    const found = await findEvent(this.events, args, context, 'upcoming');
    if (!found.event) return this.choices(found.others, context);
    const event = found.event;
    const { shown, more } = capped(event.agenda ?? []);
    const asked = memberAttendance(
      event,
      context.member.role_ids,
      context.userId,
    );
    return {
      title: oneLine(event.name),
      detail: [eventHeading(event, context), oneLine(event.location)]
        .filter(Boolean)
        .join(', '),
      groups:
        shown.length > 0
          ? [
              {
                heading: null,
                items: shown.map((entry) =>
                  item('agenda', oneLine(entry.text), {
                    detail: entry.done ? 'Done' : null,
                  }),
                ),
              },
            ]
          : [],
      more,
      note: [
        `When: ${eventWhenWords(event, context.timeZone)}.`,
        shown.length > 0
          ? 'The list is the agenda, in order.'
          : 'It has no agenda yet.',
        event.calendar_only || asked === 'optional'
          ? 'It is optional for the person asking.'
          : asked === 'required'
            ? 'The person asking has to be there.'
            : 'The person asking is not invited.',
        event.is_tentative ? 'It might not happen.' : null,
        event.description
          ? `About: ${oneLine(event.description, EVENT_DESCRIPTION_MAX_LENGTH)}`
          : null,
        ambiguityNote(found, context.timeZone),
      ]
        .filter(Boolean)
        .join(' '),
      open: { label: 'Open event', url: eventWebHref(event.id) },
    };
  }

  /** Several different events fit, or none does. */
  private choices(
    others: readonly Event[],
    context: AppToolContext,
  ): AppAnswer {
    const listed = eachEventFirst(others).slice(0, CHOICES);
    return {
      title: listed.length > 0 ? 'Which event?' : 'No event found',
      detail: oneLine(context.chapter.name),
      groups:
        listed.length > 0
          ? [
              {
                heading: null,
                items: listed.map((event) =>
                  item('event', oneLine(event.name), {
                    date: eventDay(event, context),
                    detail: eventLine(event, context, false),
                  }),
                ),
              },
            ]
          : [],
      more: others.length - listed.length,
      note:
        listed.length > 0
          ? `Ask the person which one, or call again with one of these, in the same order: ${listed.map((event) => `event:${event.id}`).join(', ')}.`
          : 'Nothing on this person’s calendar fits. Try part of the name, or a day.',
      open: { label: 'Open in Frapp', url: EVENT_LINK_PATH },
    };
  }
}
