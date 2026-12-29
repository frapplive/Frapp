import { Injectable } from '@nestjs/common';
import {
  EVENT_LINK_PATH,
  MEETING_ITEM_TEXT_MAX_LENGTH,
  meetingTypeLabel,
  minutesInShort,
  minutesWebHref,
  readMeetingContent,
  type MeetingActionItem,
  type MeetingContent,
  type MeetingDecision,
} from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { MeetingSummary } from '#domain/entities/meeting.entity';
import { actionItemWho } from '#domain/utils/minutes-action-item-who';
import { localDateIn } from '#domain/utils/zoned-time';
import {
  dayArg,
  matchByName,
  plainName,
  wordsArg,
} from '../../ask/agent/tools-chapter/chapter-tool-kit';
import { flat } from '../../ask/agent/tools-conversations/conversation-lines';
import { nameInLine, oneLine } from '../../ask/ask-lines';
import { MeetingService } from '../../meeting.service';
import { MemberService } from '../../member.service';
import {
  capped,
  item,
  type AppAnswer,
  type AppAnswerItem,
} from '../app-answer';
import type { AppTool, AppToolContext } from '../app-tool';
import { cardDay, dueWords } from './when';

/** How many recent meetings are named when none fits. */
const RECENT = 8;

const input = z.object({
  meeting: wordsArg(
    'Which meeting, by its kind or name, such as chapter, exec or cabinet. Empty for any.',
  ),
  about: wordsArg(
    'A word or two the meeting must have covered, such as formal. Empty for any.',
  ),
  on: dayArg('The day of the meeting, YYYY-MM-DD. Empty for the latest.'),
});
type Args = z.infer<typeof input>;

/**
 * One meeting's posted minutes, by the rule for reading them in Frapp
 * (`MeetingService.list` and `get`): what was decided and who does what next.
 */
@Injectable()
export class MinutesAppTool implements AppTool<Args> {
  readonly name = 'meeting_minutes';
  readonly title = 'What was decided';
  readonly description =
    "What a meeting decided and who is doing what next, from its posted minutes: the decisions with their votes, and the next steps with who owns them and when they're due. Finds the latest meeting that fits, or the one on a day.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'meetings';
  readonly input = input;

  constructor(
    private readonly meetings: MeetingService,
    private readonly members: MemberService,
  ) {}

  async run(args: Args, context: AppToolContext): Promise<AppAnswer> {
    const { chapterId, userId, timeZone } = context;
    const posted = (await this.meetings.list(chapterId, userId))
      .filter((row) => row.status === 'posted')
      .sort((a, b) => b.event_start_time.localeCompare(a.event_start_time));
    let fits = args.meeting
      ? matchByName(posted, meetingName, args.meeting)
      : posted;
    if (args.on) {
      fits = fits.filter(
        (row) =>
          localDateIn(new Date(row.event_start_time), timeZone) === args.on,
      );
    }
    if (args.about) {
      fits = fits.filter((row) =>
        covers(coveredWords(readMeetingContent(row.content)), args.about),
      );
    }
    const [meeting] = fits;
    if (!meeting) return this.none(posted, context);

    const [{ content, sections }, roster] = await Promise.all([
      this.meetings.get(chapterId, meeting.id, userId),
      this.members.findRosterByChapter(chapterId),
    ]);
    const names = new Map(
      roster.map((entry) => [entry.user_id, nameInLine(entry.display_name)]),
    );
    const decisions = capped(
      sections.includes('decisions')
        ? matchesFirst(
            content.decisions,
            (row) => `${row.headline ?? ''} ${row.text}`,
            args.about,
          ).map(decisionItem)
        : [],
    );
    // An item that only tells someone something is that person's message,
    // not a next step.
    const steps = capped(
      sections.includes('action_items')
        ? matchesFirst(
            content.action_items.filter((row) => !row.tell),
            (row) => row.text,
            args.about,
          ).map((row) => stepItem(row, names, context))
        : [],
    );
    const inShort = minutesInShort(content.tldr).map((line) =>
      /[.!?…]$/.test(line) ? oneLine(line) : `${oneLine(line)}.`,
    );
    const empty = decisions.shown.length + steps.shown.length === 0;
    return {
      title: `${oneLine(meeting.event_name)} minutes`,
      detail: cardDay(
        localDateIn(new Date(meeting.event_start_time), timeZone),
      ),
      groups: [
        { heading: 'Decisions', items: decisions.shown },
        { heading: 'Next steps', items: steps.shown },
      ].filter((group) => group.items.length > 0),
      more: decisions.more + steps.more,
      note:
        [
          `It was a ${meetingTypeLabel(meeting.meeting_type, meeting.other_label)} meeting.`,
          empty ? 'These minutes list no decisions or next steps.' : null,
          inShort.length > 0 ? `In short: ${inShort.join(' ')}` : null,
        ]
          .filter(Boolean)
          .join(' ') || null,
      open: { label: 'Read the minutes', url: minutesWebHref(meeting.id) },
    };
  }

  private none(
    posted: readonly MeetingSummary[],
    context: AppToolContext,
  ): AppAnswer {
    const recent = posted
      .slice(0, RECENT)
      .map(
        (row) =>
          `${meetingName(row)}, ${localDateIn(new Date(row.event_start_time), context.timeZone)}`,
      );
    return {
      title: posted.length > 0 ? 'No minutes found' : 'No posted minutes yet',
      detail: oneLine(context.chapter.name),
      groups: [],
      more: 0,
      note:
        recent.length > 0
          ? `No posted minutes this person can read fit that. The latest are: ${recent.join('; ')}.`
          : null,
      open: { label: 'Open in Frapp', url: EVENT_LINK_PATH },
    };
  }
}

/** "Exec: Budget review", what a meeting is looked for by. */
function meetingName(row: MeetingSummary): string {
  return `${meetingTypeLabel(row.meeting_type, row.other_label)}: ${oneLine(row.event_name)}`;
}

/** The words of the minutes a person would name a meeting's subject by. */
function coveredWords(content: MeetingContent): string {
  return [
    content.tldr,
    content.summary,
    ...content.decisions.flatMap((row) => [row.headline ?? '', row.text]),
    ...content.action_items.filter((row) => !row.tell).map((row) => row.text),
  ].join(' ');
}

function covers(text: string, about: string): boolean {
  const name = plainName(text);
  return plainName(about)
    .split(' ')
    .every((word) => name.includes(word));
}

/** What the question is about before the rest, each in the minutes' order. */
function matchesFirst<T>(
  rows: readonly T[],
  textOf: (row: T) => string,
  about: string,
): T[] {
  if (!about) return [...rows];
  const hit = (row: T) => covers(textOf(row), about);
  return [...rows.filter(hit), ...rows.filter((row) => !hit(row))];
}

/** An item's whole text, when `name` isn't all of it. */
function inFull(name: string, text: string): string | null {
  const whole = flat(text, MEETING_ITEM_TEXT_MAX_LENGTH);
  return whole === name ? null : whole;
}

function decisionItem(row: MeetingDecision): AppAnswerItem {
  const name = oneLine(row.headline) || oneLine(row.text);
  return item('decision', name, {
    detail: row.vote
      ? `${row.vote.for} to ${row.vote.against}${row.vote.abstain > 0 ? `, ${row.vote.abstain} abstained` : ''}`
      : null,
    full: inFull(name, row.text),
  });
}

function stepItem(
  row: MeetingActionItem,
  names: ReadonlyMap<string, string>,
  context: AppToolContext,
): AppAnswerItem {
  const who = actionItemWho(row);
  // Anyone who has left comes last, so the first is a name while there is one.
  const ids = who?.kind === 'members' ? who.userIds : [];
  const named = ids.flatMap((id) => names.get(id) || []);
  const people =
    who?.kind === 'invited'
      ? ['Everyone invited']
      : [
          ...named,
          ...Array<string>(ids.length - named.length).fill('A former member'),
        ];
  const [first, ...others] = people;
  const owner = first
    ? others.length > 0
      ? `${first} and ${others.length} more`
      : first
    : null;
  const name = oneLine(row.text);
  return item('step', name, {
    person: named[0] ?? null,
    date: row.due_date,
    detail:
      [owner, row.due_date ? dueWords(row.due_date, context) : null]
        .filter(Boolean)
        .join(', ') || null,
    full:
      [
        inFull(name, row.text),
        others.length > 0 ? `For: ${people.join(', ')}.` : null,
      ]
        .filter(Boolean)
        .join(' ') || null,
  });
}
