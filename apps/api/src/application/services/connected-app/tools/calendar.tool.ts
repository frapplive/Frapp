import { Injectable } from '@nestjs/common';
import { addEventDays, EVENT_LINK_PATH } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import { parseLocalDate } from '#domain/utils/zoned-time';
import {
  dayArg,
  readWindow,
  windowWords,
  wordsArg,
} from '../../ask/agent/tools-chapter/chapter-tool-kit';
import {
  eventsWithin,
  eventsWithWords,
} from '../../ask/agent/tools-chapter/event-lines';
import { oneLine } from '../../ask/ask-lines';
import { EventService } from '../../event.service';
import { capped, type AppAnswer } from '../app-answer';
import type { AppTool, AppToolContext } from '../app-tool';
import { eventItem, today } from './when';

/** With no days named, the month ahead. */
const AHEAD_DAYS = 30;
/** A school year, summer included. */
const MAX_DAYS = 366;

const input = z.object({
  from: dayArg('The first day, YYYY-MM-DD. Empty for today.'),
  to: dayArg('The last day, YYYY-MM-DD. Empty for a month after the first.'),
  words: wordsArg(
    'Only events with every one of these words in their name, description or place. Empty for every event.',
  ),
});
type Args = z.infer<typeof input>;

/** The calendar the member sees (`GET /v1/events`), between two days. */
@Injectable()
export class CalendarAppTool implements AppTool<Args> {
  readonly name = 'calendar';
  readonly title = 'The calendar';
  readonly description =
    "Every event and meeting on the person's chapter calendar between two days, past or coming up, earliest first: a week, a month or a whole semester. For one event's agenda or details, use event.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'events';
  readonly input = input;

  constructor(private readonly events: EventService) {}

  async run(args: Args, context: AppToolContext): Promise<AppAnswer> {
    // A day that isn't on the calendar is no day.
    const [asked, to] = [args.from, args.to].map((day) =>
      parseLocalDate(day) ? day : '',
    );
    // Only a last day, and one gone by, asks for what came before it.
    const past = to !== '' && to < today(context);
    const from = asked || (past ? '' : today(context));
    const window = readWindow(
      { from, to: to || (addEventDays(from, AHEAD_DAYS) ?? '') },
      context,
      { backDays: 0, aheadDays: AHEAD_DAYS, maxDays: MAX_DAYS },
    );
    const calendar = eventsWithin(
      await this.events.findByChapter(context.chapterId, context.userId, {
        endsAfter: window.start.toISOString(),
        startsBefore: window.end.toISOString(),
      }),
      window,
      context.timeZone,
    ).sort((a, b) => a.start_time.localeCompare(b.start_time));
    const fits = eventsWithWords(calendar, args.words);
    const { shown, more } = capped(fits);
    return {
      title:
        fits.length === 0
          ? 'No events'
          : `${fits.length} ${fits.length === 1 ? 'event' : 'events'}`,
      detail: oneLine(context.chapter.name),
      groups:
        shown.length > 0
          ? [
              {
                heading: null,
                items: shown.map((event) => eventItem(event, context)),
              },
            ]
          : [],
      more,
      note: [
        `These are the events ${windowWords(window, context.timeZone)}.`,
        window.shortened
          ? `One answer covers at most ${MAX_DAYS} days, so ask again for the rest.`
          : null,
        more > 0
          ? `The first ${shown.length} are here. Ask again from the day of the last one for the others.`
          : null,
        fits.length === 0 && calendar.length > 0
          ? `${calendar.length} other ${calendar.length === 1 ? 'event is' : 'events are'} on then, without those words. Leave the words out to see them.`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
      open: { label: 'Open in Frapp', url: EVENT_LINK_PATH },
    };
  }
}
