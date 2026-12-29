import { Injectable } from '@nestjs/common';
import {
  EVENT_LINK_PATH,
  meetingSectionLabel,
  minutesTldrLines,
  minutesWebHref,
  readMeetingContent,
} from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { MeetingWithoutTranscript } from '#domain/entities/meeting.entity';
import { localDateIn } from '#domain/utils/zoned-time';
import {
  dayArg,
  plainName,
} from '../../ask/agent/tools-chapter/chapter-tool-kit';
import { oneLine } from '../../ask/ask-lines';
import { MeetingService } from '../../meeting.service';
import { item, type AppAnswer } from '../app-answer';
import type { AppTool, AppToolContext } from '../app-tool';
import {
  covers,
  inFull,
  meetingName,
  minutesLines,
  type MinutesLine,
} from './minutes-lines';
import { cardDay } from './when';

/** The meetings one answer holds, and the lines of each. */
const MEETINGS = 15;
const LINES = 4;

const input = z.object({
  words: z
    .string()
    .trim()
    .min(1, 'Say what to look for.')
    .max(120)
    .describe(
      'What to look for: one to three words, such as formal venue. A meeting fits when its minutes have every one of them.',
    ),
  from: dayArg(
    'Only meetings on or after this day, YYYY-MM-DD. Empty for any.',
  ),
  to: dayArg('Only meetings on or before this day, YYYY-MM-DD. Empty for any.'),
});
type Args = z.infer<typeof input>;

interface Hit {
  row: MeetingWithoutTranscript;
  lines: MinutesLine[];
}

/**
 * Words looked for in every posted set of minutes the member can open
 * (`MeetingService.listAllPosted`). It matches words and asks no model, so it works
 * where Frapp Intelligence is off.
 */
@Injectable()
export class SearchMinutesAppTool implements AppTool<Args> {
  readonly name = 'search_minutes';
  readonly title = 'Search the minutes';
  readonly description =
    "Looks for words across every meeting's posted minutes and gives the lines that have them, each under its meeting and day, newest first. Use it for when something came up or was decided, over a semester or longer. It matches words as they are written, so try another word when nothing fits. For one meeting's minutes, use meeting_minutes.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'meetings';
  readonly input = input;

  constructor(private readonly meetings: MeetingService) {}

  async run(args: Args, context: AppToolContext): Promise<AppAnswer> {
    const { chapterId, userId } = context;
    const dayOf = (row: MeetingWithoutTranscript) =>
      localDateIn(new Date(row.event_start_time), context.timeZone);
    const looked = (
      await this.meetings.listAllPosted(chapterId, userId)
    ).filter(
      (row) =>
        (!args.from || dayOf(row) >= args.from) &&
        (!args.to || dayOf(row) <= args.to),
    );
    const hits = looked.flatMap((row) => hitIn(row, args.words, context) ?? []);
    const shown = hits.slice(0, MEETINGS);
    const cut = shown.reduce(
      (sum, { lines }) => sum + Math.max(0, lines.length - LINES),
      0,
    );
    return {
      title:
        hits.length === 0
          ? 'Nothing in the minutes'
          : `${hits.length} ${hits.length === 1 ? 'meeting' : 'meetings'}`,
      detail: oneLine(args.words),
      groups: shown.map(({ row, lines }) => ({
        heading: `${oneLine(row.event_name)}, ${cardDay(dayOf(row), context)}`,
        items: lines.slice(0, LINES).map(({ heading, text }) => {
          const name = oneLine(text);
          return item('step', name, {
            detail: heading,
            full: inFull(name, text),
          });
        }),
      })),
      more: cut,
      note: [
        `Looked through ${looked.length} posted ${looked.length === 1 ? 'set' : 'sets'} of minutes this person can read.`,
        shown.length > 0
          ? `To read all of one, ask meeting_minutes for it with whole set to true. In the same order: ${shown.map(({ row }) => `meeting:${row.id} on ${dayOf(row)}`).join(', ')}.`
          : null,
        hits.length > shown.length
          ? `${hits.length - shown.length} older ones fit too. Ask again up to ${dayOf(hits[MEETINGS].row)} for those.`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
      open:
        shown.length === 1
          ? {
              label: 'Read the minutes',
              url: minutesWebHref(shown[0].row.id),
            }
          : { label: 'Open in Frapp', url: EVENT_LINK_PATH },
    };
  }
}

/**
 * The lines to show of minutes that have every word: the ones with all of
 * them, or with any when no one line does. The TL;DR says the rest over again,
 * so its lines show only when nothing else fits.
 */
function hitIn(
  row: MeetingWithoutTranscript,
  words: string,
  context: AppToolContext,
): Hit | null {
  const content = readMeetingContent(row.content);
  const inShort = minutesTldrLines(content.tldr).map((text) => ({
    heading: meetingSectionLabel('tldr'),
    text,
  }));
  const each = plainName(words).split(' ');
  for (const lines of [minutesLines(content, context), inShort]) {
    const all = lines.filter((line) => covers(about(line), words));
    if (all.length > 0) return { row, lines: all };
    const whole = [meetingName(row), ...lines.map(about)].join(' ');
    if (!covers(whole, words)) continue;
    const some = lines.filter((line) =>
      each.some((word) => covers(about(line), word)),
    );
    if (some.length > 0) return { row, lines: some };
  }
  return null;
}

function about({ topic, text }: MinutesLine): string {
  return `${topic ?? ''} ${text}`;
}
